/*
 * Copyright (C) 2019 Square, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
#include "Context.h"
#include <pthread.h>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <memory>
#include "JavaObjectProxy.h"
#include "JsObjectProxy.h"
#include "JsMethodProxy.h"
#include "ExceptionThrowers.h"
#include "quickjs-ng/quickjs.h"

std::string getName(JNIEnv* env, jobject javaClass) {
  auto classType = env->GetObjectClass(javaClass);
  const jmethodID method = env->GetMethodID(classType, "getName", "()Ljava/lang/String;");
  auto javaString = static_cast<jstring>(env->CallObjectMethod(javaClass, method));
  const auto s = env->GetStringUTFChars(javaString, nullptr);

  std::string str(s);
  env->ReleaseStringUTFChars(javaString, s);
  env->DeleteLocalRef(javaString);
  env->DeleteLocalRef(classType);
  return str;
}

jstring newJavaString(JNIEnv* env, const char* utf8, size_t length) {
  auto bytes = env->NewByteArray(static_cast<jsize>(length));
  if (!bytes) return nullptr;
  env->SetByteArrayRegion(bytes, 0, static_cast<jsize>(length), reinterpret_cast<const jbyte*>(utf8));
  auto stringClass = env->FindClass("java/lang/String");
  auto constructor = env->GetMethodID(stringClass, "<init>", "([BLjava/lang/String;)V");
  auto charset = env->NewStringUTF("UTF-8");
  auto result = static_cast<jstring>(env->NewObject(stringClass, constructor, bytes, charset));
  env->DeleteLocalRef(charset);
  env->DeleteLocalRef(stringClass);
  env->DeleteLocalRef(bytes);
  return result;
}

namespace {

/** Most that one result or one callback may hand to Java. It bounds the Java heap a script can use. */
const int64_t MAX_CONVERTED_BYTES = 64 * 1024 * 1024;

/** What an array element costs on the Java heap, roughly. */
const int64_t ELEMENT_BYTES = 16;

/** An array can contain itself, so arrays are only followed this deep. */
const int MAX_CONVERSION_DEPTH = 64;

/** Kept free on the thread's stack for Java and for native code that does not check it. */
const size_t STACK_RESERVE = 256 * 1024;

const size_t MAX_STACK = 1024 * 1024;

/** Lets an error be described after a script has used up its memory. */
const size_t ERROR_MEMORY = 4 * 1024 * 1024;

size_t stackLeft() {
  pthread_attr_t attributes;
  if (pthread_getattr_np(pthread_self(), &attributes) != 0) return 0;
  void* lowest = nullptr;
  size_t size = 0;
  pthread_attr_getstack(&attributes, &lowest, &size);
  pthread_attr_destroy(&attributes);
  const auto here = reinterpret_cast<uintptr_t>(__builtin_frame_address(0));
  const auto end = reinterpret_cast<uintptr_t>(lowest);
  return here > end ? here - end : 0;
}

/**
 * Whether `value` is a whole number that fits an int. The engine keeps some of those as a double,
 * from JSON.parse() for example, and extensions expect an Integer.
 */
bool isInt(JSValueConst value, jint* result) {
  if (JS_VALUE_GET_TAG(value) == JS_TAG_INT) {
    *result = JS_VALUE_GET_INT(value);
    return true;
  }
  if (!JS_TAG_IS_FLOAT64(JS_VALUE_GET_TAG(value))) return false;
  const double number = JS_VALUE_GET_FLOAT64(value);
  if (!(number >= INT32_MIN && number <= INT32_MAX) || (number == 0 && std::signbit(number))) return false;
  *result = static_cast<jint>(number);
  return *result == number;
}

int stopWhenExpired(JSContext*, void* opaque) {
  return reinterpret_cast<RunClock*>(opaque)->hasExpired();
}

void jsFinalize(JSRuntime* jsRuntime, JSValueConst val) {
  auto context = reinterpret_cast<const Context*>(JS_GetRuntimeOpaque(jsRuntime));
  if (context) {
    delete reinterpret_cast<JavaObjectProxy*>(JS_GetOpaque(val, context->jsClassId));
  }
}

struct JniThreadDetacher {
  JavaVM& javaVm;

  JniThreadDetacher(JavaVM* javaVm) : javaVm(*javaVm) {
  }

  ~JniThreadDetacher() {
    javaVm.DetachCurrentThread();
  }
};

} // anonymous namespace

Context::Context(JNIEnv* env, jlong timeLimitMillis, jlong memoryLimitBytes)
    : jniVersion(env->GetVersion()), jsRuntime(JS_NewRuntime()),
      jsContext(jsRuntime ? JS_NewContext(jsRuntime) : nullptr),
      clock(static_cast<int64_t>(timeLimitMillis) * 1000000), jsClassId(0),
      booleanClass(static_cast<jclass>(env->NewGlobalRef(env->FindClass("java/lang/Boolean")))),
      integerClass(static_cast<jclass>(env->NewGlobalRef(env->FindClass("java/lang/Integer")))),
      doubleClass(static_cast<jclass>(env->NewGlobalRef(env->FindClass("java/lang/Double")))),
      objectClass(static_cast<jclass>(env->NewGlobalRef(env->FindClass("java/lang/Object")))),
      stringClass(static_cast<jclass>(env->NewGlobalRef(env->FindClass("java/lang/String")))),
      stringUtf8(static_cast<jstring>(env->NewGlobalRef(env->NewStringUTF("UTF-8")))),
      quickJsExceptionClass(static_cast<jclass>(env->NewGlobalRef(
          env->FindClass("app/cash/quickjs/QuickJsException")))),
      booleanValueOf(env->GetStaticMethodID(booleanClass, "valueOf", "(Z)Ljava/lang/Boolean;")),
      booleanGetValue(env->GetMethodID(booleanClass, "booleanValue", "()Z")),
      integerValueOf(env->GetStaticMethodID(integerClass, "valueOf", "(I)Ljava/lang/Integer;")),
      integerGetValue(env->GetMethodID(integerClass, "intValue", "()I")),
      doubleValueOf(env->GetStaticMethodID(doubleClass, "valueOf", "(D)Ljava/lang/Double;")),
      doubleGetValue(env->GetMethodID(doubleClass, "doubleValue", "()D")),
      stringGetBytes(env->GetMethodID(stringClass, "getBytes", "(Ljava/lang/String;)[B")),
      quickJsExceptionConstructor(env->GetMethodID(quickJsExceptionClass, "<init>",
                                                   "(Ljava/lang/String;Ljava/lang/String;)V")),
      memoryLimit(static_cast<size_t>(memoryLimitBytes)), convertedBytes(0), conversionDepth(0) {
  env->GetJavaVM(&javaVm);
  if (!jsRuntime) return;
  JS_SetRuntimeOpaque(jsRuntime, this);
  JS_SetMemoryLimit(jsRuntime, memoryLimit);
  JS_SetInterruptHandler(jsRuntime, stopWhenExpired, &clock);
}

Context::~Context() {
  for (auto proxy : objectProxies) {
    delete proxy;
  }
  auto env = getEnv();
  if (jsContext) clearJavaException(env);
  for (auto refs : globalReferences) {
    env->DeleteGlobalRef(refs.second);
  }
  env->DeleteGlobalRef(quickJsExceptionClass);
  env->DeleteGlobalRef(stringUtf8);
  env->DeleteGlobalRef(stringClass);
  env->DeleteGlobalRef(objectClass);
  env->DeleteGlobalRef(doubleClass);
  env->DeleteGlobalRef(integerClass);
  env->DeleteGlobalRef(booleanClass);
  if (jsContext) JS_FreeContext(jsContext);
  if (jsRuntime) JS_FreeRuntime(jsRuntime);
}

void Context::enterThread() const {
  // A nested call is on the same stack, which already has its limit.
  if (clock.isRunning()) return;
  const auto left = stackLeft();
  // Zero would turn the check off.
  const auto usable = left > STACK_RESERVE ? left - STACK_RESERVE : 1;
  JS_UpdateStackTop(jsRuntime);
  JS_SetMaxStackSize(jsRuntime, std::min(usable, MAX_STACK));
}

void Context::startConversion() {
  convertedBytes = 0;
}

bool Context::convert(JNIEnv* env, int64_t bytes) {
  convertedBytes += bytes;
  if (convertedBytes > MAX_CONVERTED_BYTES) {
    throwJsExceptionFmt(env, this, "The script's result is too large");
    return false;
  }
  return true;
}

bool Context::arrayLength(JNIEnv* env, JSValueConst array, jsize* length) {
  int64_t value = 0;
  if (JS_GetLength(jsContext, array, &value) < 0) {
    throwJsException(env, JS_EXCEPTION);
    return false;
  }
  if (value > MAX_CONVERTED_BYTES / ELEMENT_BYTES) {
    throwJsExceptionFmt(env, this, "The script's result is too large");
    return false;
  }
  *length = static_cast<jsize>(value);
  return convert(env, value * ELEMENT_BYTES);
}

jobject Context::execute(JNIEnv* env, jbyteArray byteCode) {
  const auto buffer = env->GetByteArrayElements(byteCode, nullptr);
  const auto bufferLength = env->GetArrayLength(byteCode);
  const auto flags = JS_READ_OBJ_BYTECODE | JS_READ_OBJ_REFERENCE;
  auto obj = JS_ReadObject(jsContext, reinterpret_cast<const uint8_t*>(buffer), bufferLength, flags);
  env->ReleaseByteArrayElements(byteCode, buffer, JNI_ABORT);

  if (JS_IsException(obj)) {
    throwJsException(env, obj);
    return nullptr;
  }

  if (JS_ResolveModule(jsContext, obj)) {
    JS_FreeValue(jsContext, obj);
    throwJsExceptionFmt(env, this, "Failed to resolve JS module");
    return nullptr;
  }

  auto val = JS_EvalFunction(jsContext, obj);
  startConversion();
  jobject result;
  if (!JS_IsException(val)) {
    result = toJavaObject(env, val, false);
  } else {
    result = nullptr;
    throwJsException(env, val);
  }
  JS_FreeValue(jsContext, val);

  return result;
}

jbyteArray Context::compile(JNIEnv* env, jstring source, jstring file) {
  const auto sourceCode = toCppString(env, source);
  const auto fileName = toCppString(env, file);
  if (env->ExceptionCheck()) return nullptr;

  auto compiled = JS_Eval(jsContext, sourceCode.c_str(), sourceCode.length(), fileName.c_str(),
                          JS_EVAL_FLAG_COMPILE_ONLY);

  if (JS_IsException(compiled)) {
    // TODO: figure out how to get the failing line number into the exception.
    throwJsException(env, compiled);
    return nullptr;
  }

  size_t bufferLength = 0;
  auto buffer = JS_WriteObject(jsContext, &bufferLength, compiled, JS_WRITE_OBJ_BYTECODE | JS_WRITE_OBJ_REFERENCE);

  auto result = buffer && bufferLength > 0 ? env->NewByteArray(bufferLength) : nullptr;
  if (result) {
    env->SetByteArrayRegion(result, 0, bufferLength, reinterpret_cast<const jbyte*>(buffer));
  } else if (!env->ExceptionCheck()) {
    throwJsException(env, JS_EXCEPTION);
  }

  JS_FreeValue(jsContext, compiled);
  js_free(jsContext, buffer);

  return result;
}

JsObjectProxy* Context::getObjectProxy(JNIEnv* env, jstring name, jobjectArray methods) {
  JSValue global = JS_GetGlobalObject(jsContext);

  const char* nameStr = env->GetStringUTFChars(name, 0);

  JSValue obj = JS_GetPropertyStr(jsContext, global, nameStr);

  JsObjectProxy* jsObjectProxy = nullptr;
  if (JS_IsObject(obj)) {
    jsObjectProxy = new JsObjectProxy(nameStr);
    jsize numMethods = env->GetArrayLength(methods);
    jmethodID getName = nullptr;
    for (int i = 0; i < numMethods && !env->ExceptionCheck(); ++i) {
      jobject method = env->GetObjectArrayElement(methods, i);
      if (!getName) {
        jclass methodClass = env->GetObjectClass(method);
        getName = env->GetMethodID(methodClass, "getName", "()Ljava/lang/String;");
      }
      jstring methodName = static_cast<jstring>(env->CallObjectMethod(method, getName));
      const char* methodNameStr = env->GetStringUTFChars(methodName, 0);

      JSValue prop = JS_GetPropertyStr(jsContext, obj, methodNameStr);
      if (JS_IsFunction(jsContext, prop)) {
        jsObjectProxy->methods.push_back(new JsMethodProxy(this, env, methodNameStr, method));
      } else {
        const char* msg = JS_IsUndefined(prop)
                          ? "JavaScript global %s has no method called %s"
                          : "JavaScript property %s.%s not callable";
        throwJsExceptionFmt(env, this, msg, nameStr, methodNameStr);
      }
      JS_FreeValue(jsContext, prop);
      env->ReleaseStringUTFChars(methodName, methodNameStr);
    }
    if (!env->ExceptionCheck()) {
      objectProxies.push_back(jsObjectProxy);
    } else {
      delete jsObjectProxy;
      jsObjectProxy = nullptr;
    }
  } else if (JS_IsException(obj)) {
    throwJsException(env, obj);
  } else {
    const char* msg = JS_IsUndefined(obj)
                      ? "A global JavaScript object called %s was not found"
                      : "JavaScript global called %s is not an object";
    throwJavaException(env, "java/lang/IllegalArgumentException", msg, nameStr);
  }

  JS_FreeValue(jsContext, obj);

  env->ReleaseStringUTFChars(name, nameStr);
  JS_FreeValue(jsContext, global);

  return jsObjectProxy;
}

void Context::setObjectProxy(JNIEnv* env, jstring name, jobject object, jobjectArray methods) {
  auto global = JS_GetGlobalObject(jsContext);

  const char* nameStr = env->GetStringUTFChars(name, 0);

  const auto objName = JS_NewAtom(jsContext, nameStr);
  if (!JS_HasProperty(jsContext, global, objName)) {
    if (jsClassId == 0) {
      JS_NewClassID(jsRuntime, &jsClassId);
      JSClassDef classDef;
      memset(&classDef, 0, sizeof(JSClassDef));
      classDef.class_name = "QuickJsAndroidProxy";
      classDef.finalizer = jsFinalize;
      if (JS_NewClass(jsRuntime, jsClassId, &classDef)) {
        jsClassId = 0;
        throwJavaException(env, "java/lang/NullPointerException",
                           "Failed to allocate JavaScript proxy class");
      }
    }
    if (jsClassId != 0) {
      auto proxy = JS_NewObjectClass(jsContext, jsClassId);
      if (JS_IsException(proxy) || JS_SetProperty(jsContext, global, objName, proxy) <= 0) {
        throwJsException(env, proxy);
      } else {
        std::unique_ptr<JavaObjectProxy> javaObject(new JavaObjectProxy(this, env, nameStr, object, methods, proxy));
        if (!env->ExceptionCheck()) {
          JS_SetOpaque(proxy, javaObject.release());
        }
      }
    }
  } else {
    throwJavaException(env, "java/lang/IllegalArgumentException",
                       "A global object called %s already exists", nameStr);
  }
  JS_FreeAtom(jsContext, objName);
  env->ReleaseStringUTFChars(name, nameStr);
  JS_FreeValue(jsContext, global);
}

jobject
Context::toJavaObject(JNIEnv* env, const JSValueConst& value, bool throwOnUnsupportedType) {
  jobject result = nullptr;
  switch (JS_VALUE_GET_NORM_TAG(value)) {
    case JS_TAG_EXCEPTION: {
      throwJsException(env, value);
      result = nullptr;
      break;
    }

    case JS_TAG_STRING:
    case JS_TAG_STRING_ROPE: {
      result = toJavaString(env, value);
      break;
    }

    case JS_TAG_BOOL: {
      jvalue v;
      v.z = static_cast<jboolean>(JS_VALUE_GET_BOOL(value));
      result = env->CallStaticObjectMethodA(booleanClass, booleanValueOf, &v);
      break;
    }

    case JS_TAG_INT:
    case JS_TAG_FLOAT64: {
      jvalue v;
      if (!isInt(value, &v.i)) {
        v.d = static_cast<jdouble>(JS_VALUE_GET_FLOAT64(value));
        result = env->CallStaticObjectMethodA(doubleClass, doubleValueOf, &v);
        break;
      }
      result = env->CallStaticObjectMethodA(integerClass, integerValueOf, &v);
      break;
    }

    case JS_TAG_NULL:
    case JS_TAG_UNDEFINED:
      result = nullptr;
      break;

    case JS_TAG_OBJECT:
      if (JS_IsArray(value)) {
        jsize length = 0;
        if (conversionDepth >= MAX_CONVERSION_DEPTH) {
          throwJsExceptionFmt(env, this, "The script's result is nested too deeply");
          break;
        }
        if (!arrayLength(env, value, &length)) break;
        result = env->NewObjectArray(length, objectClass, nullptr);
        conversionDepth++;
        for (jsize i = 0; i < length && !env->ExceptionCheck(); i++) {
          auto element = JS_GetPropertyUint32(jsContext, value, i);
          auto javaElement = toJavaObject(env, element);
          if (!env->ExceptionCheck()) {
            env->SetObjectArrayElement(static_cast<jobjectArray>(result), i, javaElement);
          }
          env->DeleteLocalRef(javaElement);
          JS_FreeValue(jsContext, element);
        }
        conversionDepth--;
        break;
      }
      // Fall through.
    default:
      if (throwOnUnsupportedType) {
        throwJsExceptionFmt(env, this, "Cannot marshal value %s to Java", describe(value).c_str());
      }
      result = nullptr;
      break;
  }
  return result;
}

jobject Context::eval(JNIEnv* env, jstring source, jstring file) {
  std::string sourceCodeString = toCppString(env, source);

  std::string fileName = toCppString(env, file);
  if (env->ExceptionCheck()) return nullptr;

  JSValue evalValue = JS_Eval(jsContext, sourceCodeString.c_str(), sourceCodeString.length(),
                              fileName.c_str(), JS_EVAL_TYPE_GLOBAL);

  startConversion();
  jobject result = toJavaObject(env, evalValue, false);

  JS_FreeValue(jsContext, evalValue);

  return result;
}

Context::JavaToJavaScript
Context::getJavaToJsConverter(JNIEnv* env, jclass type, bool boxed) {
  const auto typeName = getName(env, type);
  if (!typeName.empty() && typeName[0] == '[') {
    // type is an array.
    const jmethodID method = env->GetMethodID(env->GetObjectClass(type),
                                              "getComponentType",
                                              "()Ljava/lang/Class;");
    auto elementType = static_cast<jclass>(env->CallObjectMethod(type, method));
    const auto elementTypeName = getName(env, elementType);
    if (elementTypeName == "double") {
      return [](Context* c, JNIEnv* env, jvalue v) {
        if (!v.l) return JS_NULL;
        JSValue result = JS_NewArray(c->jsContext);
        if (JS_IsException(result)) return result;
        auto elements = env->GetDoubleArrayElements(static_cast<jdoubleArray>(v.l), nullptr);
        const auto length = env->GetArrayLength(static_cast<jarray>(v.l));
        for (jsize i = 0; i < length && !env->ExceptionCheck(); i++) {
          if (JS_SetPropertyUint32(c->jsContext, result, i, JS_NewNumber(c->jsContext, elements[i])) < 0) {
            JS_FreeValue(c->jsContext, result);
            result = JS_EXCEPTION;
            break;
          }
        }
        env->ReleaseDoubleArrayElements(static_cast<jdoubleArray>(v.l), elements, JNI_ABORT);
        if (env->ExceptionCheck()) {
          JS_FreeValue(c->jsContext, result);
          return c->throwJavaExceptionFromJs(env);
        }
        return result;
      };
    } else if (elementTypeName == "int") {
      return [](Context* c, JNIEnv* env, jvalue v) {
        if (!v.l) return JS_NULL;
        JSValue result = JS_NewArray(c->jsContext);
        if (JS_IsException(result)) return result;
        auto elements = env->GetIntArrayElements(static_cast<jintArray >(v.l), nullptr);
        const auto length = env->GetArrayLength(static_cast<jarray>(v.l));
        for (jsize i = 0; i < length && !env->ExceptionCheck(); i++) {
          if (JS_SetPropertyUint32(c->jsContext, result, i, JS_NewInt32(c->jsContext, elements[i])) < 0) {
            JS_FreeValue(c->jsContext, result);
            result = JS_EXCEPTION;
            break;
          }
        }
        env->ReleaseIntArrayElements(static_cast<jintArray>(v.l), elements, JNI_ABORT);
        if (env->ExceptionCheck()) {
          JS_FreeValue(c->jsContext, result);
          return c->throwJavaExceptionFromJs(env);
        }
        return result;
      };
    } else if (elementTypeName == "boolean") {
      return [](Context* c, JNIEnv* env, jvalue v) {
        if (!v.l) return JS_NULL;
        JSValue result = JS_NewArray(c->jsContext);
        if (JS_IsException(result)) return result;
        auto elements = env->GetBooleanArrayElements(static_cast<jbooleanArray>(v.l), nullptr);
        const auto length = env->GetArrayLength(static_cast<jarray>(v.l));
        for (jsize i = 0; i < length && !env->ExceptionCheck(); i++) {
          if (JS_SetPropertyUint32(c->jsContext, result, i, JS_NewBool(c->jsContext, elements[i])) < 0) {
            JS_FreeValue(c->jsContext, result);
            result = JS_EXCEPTION;
            break;
          }
        }
        env->ReleaseBooleanArrayElements(static_cast<jbooleanArray>(v.l), elements, JNI_ABORT);
        if (env->ExceptionCheck()) {
          JS_FreeValue(c->jsContext, result);
          return c->throwJavaExceptionFromJs(env);
        }
        return result;
      };
    } else {
      auto converter = getJavaToJsConverter(env, elementType, true);
      return [converter](Context* c, JNIEnv* env, jvalue v) {
        if (!v.l) return JS_NULL;
        JSValue result = JS_NewArray(c->jsContext);
        if (JS_IsException(result)) return result;
        jvalue element;
        const auto length = env->GetArrayLength(static_cast<jarray>(v.l));
        for (jsize i = 0; i < length && !env->ExceptionCheck(); i++) {
          element.l = env->GetObjectArrayElement(static_cast<jobjectArray >(v.l), i);
          if (!env->ExceptionCheck()) {
            if (JS_SetPropertyUint32(c->jsContext, result, i, converter(c, env, element)) < 0) {
              JS_FreeValue(c->jsContext, result);
              result = JS_EXCEPTION;
              break;
            }
          }
          env->DeleteLocalRef(element.l);
        }
        if (env->ExceptionCheck()) {
          JS_FreeValue(c->jsContext, result);
          return c->throwJavaExceptionFromJs(env);
        }
        return result;
      };
    }
  }

  if (typeName == "java.lang.String") {
    return [](Context* c, JNIEnv* env, jvalue v) {
      if (!v.l) return JS_NULL;
      std::string string = c->toCppString(env, static_cast<jstring>(v.l));
      auto jsString = JS_NewStringLen(c->jsContext, string.data(), string.length());
      return jsString;
    };
  } else if (typeName == "java.lang.Double" || (typeName == "double" && boxed)) {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return v.l != nullptr
             ? JS_NewNumber(c->jsContext, env->CallDoubleMethod(v.l, c->doubleGetValue))
             : JS_NULL;
    };
  } else if (typeName == "java.lang.Integer" || (typeName == "int" && boxed)) {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return v.l != nullptr
             ? JS_NewInt32(c->jsContext, env->CallIntMethod(v.l, c->integerGetValue))
             : JS_NULL;
    };
  } else if (typeName == "java.lang.Boolean" || (typeName == "boolean" && boxed)) {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return v.l != nullptr
             ? JS_NewBool(c->jsContext, env->CallBooleanMethod(v.l, c->booleanGetValue))
             : JS_NULL;
    };
  } else if (typeName == "double") {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return JS_NewNumber(c->jsContext, v.d);
    };
  } else if (typeName == "int") {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return JS_NewInt32(c->jsContext, v.i);
    };
  } else if (typeName == "boolean") {
    return [](Context* c, JNIEnv* env, jvalue v) {
      return JS_NewBool(c->jsContext, v.z);
    };
  } else if (typeName == "java.lang.Object") {
    return [](Context* c, JNIEnv* env, jvalue v) {
      if (!v.l) return JS_NULL;
      auto converter = c->getJavaToJsConverter(env, env->GetObjectClass(v.l), true);
      if (env->ExceptionCheck()) return c->throwJavaExceptionFromJs(env);
      return converter(c, env, v);
    };
  } else if (typeName == "void") {
    return [](Context*, JNIEnv* env, jvalue) {
      return JS_UNDEFINED;
    };
  } else {
    // Throw an exception for unsupported argument type.
    throwJavaException(env, "java/lang/IllegalArgumentException", "Unsupported Java type %s",
                       typeName.c_str());
    return [typeName](Context* context, JNIEnv* env, jvalue) {
      return JS_ThrowTypeError(context->jsContext, "Unsupported Java type %s", typeName.c_str());
    };
  }
}

Context::JavaScriptToJava
Context::getJsToJavaConverter(JNIEnv* env, jclass type, bool boxed) {
  const auto typeName = getName(env, type);
  if (!typeName.empty() && typeName[0] == '[') {
    // type is an array.
    const jmethodID method = env->GetMethodID(env->GetObjectClass(type),
                                              "getComponentType",
                                              "()Ljava/lang/Class;");
    auto elementType = static_cast<jclass>(env->CallObjectMethod(type, method));
    const auto elementTypeName = getName(env, elementType);
    if (elementTypeName == "double") {
      return [](Context* c, JNIEnv* env, const JSValueConst& v) {
        jvalue result;
        if (JS_IsNull(v) || JS_IsUndefined(v)) {
          result.l = nullptr;
        } else if (JS_IsException(v)) {
          result.l = nullptr;
          c->throwJsException(env, v);
        } else {
          jsize length = 0;
          if (!c->arrayLength(env, v, &length)) {
            result.l = nullptr;
          } else {
            result.l = env->NewDoubleArray(length);
            for (int i = 0; i < length && !env->ExceptionCheck(); i++) {
              double element;
              auto jsElement = JS_GetPropertyUint32(c->jsContext, v, i);
              if (!JS_IsNumber(jsElement)) {
                throwJavaException(env, "java/lang/IllegalArgumentException",
                                   "Cannot convert value %s to double", c->describe(jsElement).c_str());
              } else if (JS_ToFloat64(c->jsContext, &element, jsElement)) {
                c->throwJsException(env, jsElement);
              } else {
                env->SetDoubleArrayRegion(static_cast<jdoubleArray>(result.l), i, 1, &element);
              }
              JS_FreeValue(c->jsContext, jsElement);
            }
          }
        }
        return result;
      };
    } else if (elementTypeName == "int") {
      return [](Context* c, JNIEnv* env, const JSValueConst& v) {
        jvalue result;
        if (JS_IsNull(v) || JS_IsUndefined(v)) {
          result.l = nullptr;
        } else if (JS_IsException(v)) {
          result.l = nullptr;
          c->throwJsException(env, v);
        } else {
          jsize length = 0;
          if (!c->arrayLength(env, v, &length)) {
            result.l = nullptr;
          } else {
            result.l = env->NewIntArray(length);
            for (int i = 0; i < length && !env->ExceptionCheck(); i++) {
              jint element;
              auto jsElement = JS_GetPropertyUint32(c->jsContext, v, i);
              if (!isInt(jsElement, &element)) {
                throwJavaException(env, "java/lang/IllegalArgumentException",
                                   "Cannot convert value %s to int", c->describe(jsElement).c_str());
              } else {
                env->SetIntArrayRegion(static_cast<jintArray>(result.l), i, 1, &element);
              }
              JS_FreeValue(c->jsContext, jsElement);
            }
          }
        }
        return result;
      };
    } else if (elementTypeName == "boolean") {
      return [](Context* c, JNIEnv* env, const JSValueConst& v) {
        jvalue result;
        if (JS_IsNull(v) || JS_IsUndefined(v)) {
          result.l = nullptr;
        } else if (JS_IsException(v)) {
          result.l = nullptr;
          c->throwJsException(env, v);
        } else {
          jsize length = 0;
          if (!c->arrayLength(env, v, &length)) {
            result.l = nullptr;
          } else {
            result.l = env->NewBooleanArray(length);
            for (int i = 0; i < length && !env->ExceptionCheck(); i++) {
              auto jsElement = JS_GetPropertyUint32(c->jsContext, v, i);
              if (!JS_IsBool(jsElement)) {
                throwJavaException(env, "java/lang/IllegalArgumentException",
                                   "Cannot convert value %s to boolean", c->describe(jsElement).c_str());
              } else {
                int r = JS_ToBool(c->jsContext, jsElement);
                if (r < 0) {
                  c->throwJsException(env, jsElement);
                } else {
                  jboolean element = r != 0;
                  env->SetBooleanArrayRegion(static_cast<jbooleanArray>(result.l), i, 1, &element);
                }
              }
              JS_FreeValue(c->jsContext, jsElement);
            }
          }
        }
        return result;
      };
    } else {
      auto converter = getJsToJavaConverter(env, elementType, true);
      auto elementTypeGlobalRef = getGlobalRef(env, elementType);
      return [converter, elementTypeGlobalRef](Context* c, JNIEnv* env,
                                               const JSValueConst& v) {
        jvalue result;
        if (JS_IsNull(v) || JS_IsUndefined(v)) {
          result.l = nullptr;
        } else if (JS_IsException(v)) {
          result.l = nullptr;
          c->throwJsException(env, v);
        } else {
          jsize length = 0;
          if (!c->arrayLength(env, v, &length)) {
            result.l = nullptr;
          } else {
            result.l = env->NewObjectArray(length, elementTypeGlobalRef, nullptr);
            for (int i = 0; i < length && !env->ExceptionCheck(); i++) {
              auto jsElement = JS_GetPropertyUint32(c->jsContext, v, i);
              jvalue element = converter(c, env, jsElement);
              JS_FreeValue(c->jsContext, jsElement);
              if (env->ExceptionCheck()) break;
              env->SetObjectArrayElement(static_cast<jobjectArray>(result.l), i, element.l);
              env->DeleteLocalRef(element.l);
            }
          }
        }
        return result;
      };
    }
  }

  if (typeName == "java.lang.String") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (JS_IsNull(v) || JS_IsUndefined(v)) {
        result.l = nullptr;
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else if (!JS_IsString(v)) {
        result.l = nullptr;
        throwJavaException(env, "java/lang/IllegalArgumentException",
                           "Cannot convert value %s to String", c->describe(v).c_str());
      } else {
        result.l = c->toJavaString(env, v);
      }
      return result;
    };
  } else if (typeName == "java.lang.Double" || (typeName == "double" && boxed)) {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (JS_IsNull(v) || JS_IsUndefined(v)) {
        result.l = nullptr;
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else {
        if (JS_ToFloat64(c->jsContext, &result.d, v)) {
          c->throwJsException(env, v);
          result.l = nullptr;
        } else {
          result.l = env->CallStaticObjectMethodA(c->doubleClass, c->doubleValueOf, &result);
        }
      }
      return result;
    };
  } else if (typeName == "java.lang.Integer" || (typeName == "int" && boxed)) {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (JS_IsNull(v) || JS_IsUndefined(v)) {
        result.l = nullptr;
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else {
        if (JS_ToInt32(c->jsContext, &result.i, v)) {
          c->throwJsException(env, v);
          result.l = nullptr;
        } else {
          result.l = env->CallStaticObjectMethodA(c->integerClass, c->integerValueOf, &result);
        }
      }
      return result;
    };
  } else if (typeName == "java.lang.Boolean" || (typeName == "boolean" && boxed)) {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (JS_IsNull(v) || JS_IsUndefined(v)) {
        result.l = nullptr;
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else {
        int r = JS_ToBool(c->jsContext, v);
        if (r < 0) {
          c->throwJsException(env, v);
          result.l = nullptr;
        } else {
          result.z = r != 0;
          result.l = env->CallStaticObjectMethodA(c->booleanClass, c->booleanValueOf, &result);
        }
      }
      return result;
    };
  } else if (typeName == "double") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (!JS_IsNumber(v)) {
        result.l = nullptr;
        throwJavaException(env, "java/lang/IllegalArgumentException",
                           "Cannot convert value %s to double", c->describe(v).c_str());
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else if (JS_ToFloat64(c->jsContext, &result.d, v)) {
        c->throwJsException(env, v);
      }
      return result;
    };
  } else if (typeName == "int") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (!isInt(v, &result.i)) {
        result.l = nullptr;
        throwJavaException(env, "java/lang/IllegalArgumentException",
                           "Cannot convert value %s to int", c->describe(v).c_str());
      }
      return result;
    };
  } else if (typeName == "boolean") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      if (!JS_IsBool(v)) {
        result.l = nullptr;
        throwJavaException(env, "java/lang/IllegalArgumentException",
                           "Cannot convert value %s to boolean", c->describe(v).c_str());
      } else if (JS_IsException(v)) {
        result.l = nullptr;
        c->throwJsException(env, v);
      } else {
        int r = JS_ToBool(c->jsContext, v);
        if (r < 0) {
          c->throwJsException(env, v);
        }
        result.z = r != 0;
      }
      return result;
    };
  } else if (typeName == "java.lang.Object") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      result.l = c->toJavaObject(env, v);
      return result;
    };
  } else if (typeName == "void") {
    return [](Context* c, JNIEnv* env, const JSValueConst& v) {
      jvalue result;
      result.l = nullptr;
      if (JS_IsException(v)) {
        c->throwJsException(env, v);
      }
      return result;
    };
  } else {
    // Throw an exception for unsupported argument type.
    throwJavaException(env, "java/lang/IllegalArgumentException", "Unsupported Java type %s",
                       typeName.c_str());
    return [typeName](Context* context, JNIEnv* env, const JSValueConst&) {
      throwJavaException(env, "java/lang/IllegalArgumentException",
                         "Unsupported Java type %s", typeName.c_str());
      jvalue result;
      result.l = nullptr;
      return result;
    };
  }
}

void Context::throwJsException(JNIEnv* env, const JSValue& value) {
  // Reading the error can run the script's own code, so the limits stay on. Only leave some memory.
  JS_SetMemoryLimit(jsRuntime, memoryLimit + ERROR_MEMORY);
  JSValue exceptionValue = JS_GetException(jsContext);

  JSValue messageValue = JS_GetPropertyStr(jsContext, exceptionValue, "message");
  // If the JS does a `throw 2;`, there won't be a message property.
  std::string message = describe(JS_IsUndefined(messageValue) ? exceptionValue : messageValue);
  JS_FreeValue(jsContext, messageValue);
  JSValue stackValue = JS_GetPropertyStr(jsContext, exceptionValue, "stack");
  std::string stack = describe(stackValue);
  JS_FreeValue(jsContext, stackValue);
  JS_FreeValue(jsContext, exceptionValue);
  // Whatever went wrong while reading the error is not worth reporting.
  JS_FreeValue(jsContext, JS_GetException(jsContext));
  JS_SetMemoryLimit(jsRuntime, memoryLimit);
  if (clock.wasStopped()) {
    message = "The script was stopped because it ran for more than "
        + std::to_string(clock.limitMillis()) + " ms";
    clearJavaException(env);
  }

  jstring javaStack = newJavaString(env, stack.data(), stack.length());
  if (!javaStack) return;

  jthrowable cause = static_cast<jthrowable>(JS_GetContextOpaque(jsContext));
  JS_SetContextOpaque(jsContext, nullptr);

  jobject exception;
  if (cause) {
    exception = env->NewLocalRef(cause);
    env->DeleteGlobalRef(cause);

    // add the JavaScript stack to this exception.
    const jmethodID addJavaScriptStack =
        env->GetStaticMethodID(quickJsExceptionClass,
                               "addJavaScriptStack",
                               "(Ljava/lang/Throwable;Ljava/lang/String;)V");
    env->CallStaticVoidMethod(quickJsExceptionClass, addJavaScriptStack, exception,
                              javaStack);
  } else {
    jstring javaMessage = newJavaString(env, message.data(), message.length());
    if (!javaMessage) return;
    exception = env->NewObject(quickJsExceptionClass,
                               quickJsExceptionConstructor,
                               javaMessage,
                               javaStack);
    env->DeleteLocalRef(javaMessage);
  }

  env->DeleteLocalRef(javaStack);
  if (env->ExceptionCheck()) return;

  env->Throw(static_cast<jthrowable>(exception));
}

JSValue Context::throwJavaExceptionFromJs(JNIEnv* env) const {
  auto exception = env->ExceptionOccurred();
  env->ExceptionClear();
  clearJavaException(env); // The script may have caught an earlier one.
  JS_SetContextOpaque(jsContext, env->NewGlobalRef(exception));
  env->DeleteLocalRef(exception);
  JS_ThrowInternalError(jsContext, "Java Exception");
  JS_ResetUncatchableError(jsContext); // The engine lets no script catch an internal error.
  return JS_EXCEPTION;
}

void Context::clearJavaException(JNIEnv* env) const {
  auto exception = static_cast<jthrowable>(JS_GetContextOpaque(jsContext));
  if (exception) {
    JS_SetContextOpaque(jsContext, nullptr);
    env->DeleteGlobalRef(exception);
  }
}

std::string Context::describe(JSValueConst value) const {
  // Enough for any real message or stack, and small enough to copy without a second thought.
  const size_t longest = 64 * 1024;
  size_t length = 0;
  const char* string = JS_ToCStringLen(jsContext, &length, value);
  if (!string) {
    JS_FreeValue(jsContext, JS_GetException(jsContext));
    return "(unknown)";
  }
  std::string result(string, std::min(length, longest));
  JS_FreeCString(jsContext, string);
  return result;
}

JNIEnv* Context::getEnv() const {
  JNIEnv* env = nullptr;
  javaVm->GetEnv(reinterpret_cast<void**>(&env), jniVersion);
  if (env) {
    return env;
  }

  javaVm->AttachCurrentThread(
#ifdef __ANDROID__
      &env,
#else
      reinterpret_cast<void**>(&env),
#endif
      nullptr);
  if (env) {
    thread_local JniThreadDetacher detacher(javaVm);
  }
  return env;
}

JSValue
Context::jsCall(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv, int magic) {
  auto context = reinterpret_cast<const Context*>(JS_GetRuntimeOpaque(JS_GetRuntime(ctx)));
  if (context) {
    auto proxy = reinterpret_cast<const JavaObjectProxy*>(JS_GetOpaque(this_val, context->jsClassId));
    if (proxy) {
      return proxy->call(magic, argc, argv);
    }
  }
  return JS_ThrowReferenceError(ctx, "Null Java Proxy");
}

jclass Context::getGlobalRef(JNIEnv* env, jclass clazz) {
  auto name = getName(env, clazz);
  auto i = globalReferences.find(name);
  if (i != globalReferences.end()) {
    return i->second;
  }

  auto globalRef = static_cast<jclass>(env->NewGlobalRef(clazz));
  globalReferences[name] = globalRef;
  return globalRef;
}

/*
 * Converts `string` to UTF-8. Prefer this over `GetStringUTFChars()` for any string that might
 * contain non-ASCII characters because that function returns modified UTF-8.
 */
std::string Context::toCppString(JNIEnv* env, jstring string) const {
  const jbyteArray utf8BytesObject = static_cast<jbyteArray>(env->CallObjectMethod(string, stringGetBytes, stringUtf8));
  if (!utf8BytesObject) return std::string();
  size_t utf8Length = env->GetArrayLength(utf8BytesObject);
  jbyte* utf8Bytes = env->GetByteArrayElements(utf8BytesObject, NULL);
  std::string result = std::string(reinterpret_cast<char*>(utf8Bytes), utf8Length);
  env->ReleaseByteArrayElements(utf8BytesObject, utf8Bytes, JNI_ABORT);
  env->DeleteLocalRef(utf8BytesObject);
  return result;
}

/*
 * Converts `value` to a Java string. Prefer this over `NewStringUTF()` for any string that might
 * contain non-ASCII characters because that function expects modified UTF-8.
 */
jstring Context::toJavaString(JNIEnv* env, const JSValueConst& value) {
  size_t length = 0;
  const char* string = JS_ToCStringLen(jsContext, &length, value);
  if (!string) {
    throwJsException(env, JS_EXCEPTION);
    return nullptr;
  }
  jstring result = convert(env, static_cast<int64_t>(length)) ? newJavaString(env, string, length) : nullptr;
  JS_FreeCString(jsContext, string);
  return result;
}
