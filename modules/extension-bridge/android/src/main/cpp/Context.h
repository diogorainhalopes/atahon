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
#ifndef QUICKJS_ANDROID_CONTEXT_H
#define QUICKJS_ANDROID_CONTEXT_H

#include <jni.h>
#include <functional>
#include <string>
#include <vector>
#include <unordered_map>
#include "RunClock.h"
#include "quickjs-ng/quickjs.h"

class JsObjectProxy;

class Context {
public:
  Context(JNIEnv *env, jlong timeLimitMillis, jlong memoryLimitBytes);
  ~Context();

  JsObjectProxy* getObjectProxy(JNIEnv*, jstring name, jobjectArray methods);
  void setObjectProxy(JNIEnv*, jstring name, jobject object, jobjectArray methods);
  jobject eval(JNIEnv*, jstring source, jstring file);
  jobject execute(JNIEnv*, jbyteArray byteCode);
  jbyteArray compile(JNIEnv*, jstring source, jstring file);
  typedef std::function<JSValueConst(Context*, JNIEnv*, jvalue)> JavaToJavaScript;
  JavaToJavaScript getJavaToJsConverter(JNIEnv*, jclass type, bool boxed);
  typedef std::function<jvalue(Context*, JNIEnv*, JSValueConst)> JavaScriptToJava;
  JavaScriptToJava getJsToJavaConverter(JNIEnv*, jclass type, bool boxed);

  jobject toJavaObject(JNIEnv*, const JSValue& value, bool throwOnUnsupportedType = true);
  void throwJsException(JNIEnv*, const JSValue& value);
  JSValue throwJavaExceptionFromJs(JNIEnv*) const;

  /** Call before running anything. It fits the stack limit to the thread the call is on. */
  void enterThread() const;

  /** Forgets a Java exception that the script caught, so a later error is not mistaken for it. */
  void clearJavaException(JNIEnv*) const;

  /** Starts counting what is handed to Java from zero. */
  void startConversion();

  /** Counts `bytes` handed to Java. Returns false, with a Java exception, if it is too much. */
  bool convert(JNIEnv*, int64_t bytes);

  /** Reads the length of an array. Returns false, with a Java exception, if it cannot be used. */
  bool arrayLength(JNIEnv*, JSValueConst array, jsize* length);

  JNIEnv* getEnv() const;

  static JSValue
  jsCall(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv, int magic);

  jclass getGlobalRef(JNIEnv* env, jclass clazz);
  std::string toCppString(JNIEnv* env, jstring string) const;
  /** Returns null with a Java exception if `value` has no string form or is too large. */
  jstring toJavaString(JNIEnv* env, const JSValueConst& value);

  /** What `value` looks like, for an error message. Never throws. */
  std::string describe(JSValueConst value) const;

  JavaVM* javaVm;
  const jint jniVersion;
  JSRuntime *jsRuntime;
  JSContext *jsContext;
  mutable RunClock clock;
  JSClassID jsClassId;
  jclass booleanClass;
  jclass integerClass;
  jclass doubleClass;
  jclass objectClass;
  jclass stringClass;
  jstring stringUtf8;
  jclass quickJsExceptionClass;
  jmethodID booleanValueOf;
  jmethodID booleanGetValue;
  jmethodID integerValueOf;
  jmethodID integerGetValue;
  jmethodID doubleValueOf;
  jmethodID doubleGetValue;
  jmethodID stringGetBytes;
  jmethodID quickJsExceptionConstructor;
  const size_t memoryLimit;
  int64_t convertedBytes;
  int conversionDepth;
  std::vector<JsObjectProxy*> objectProxies;
  std::unordered_map<std::string, jclass> globalReferences;
};

std::string getName(JNIEnv* env, jobject javaClass);

/** Like NewStringUTF(), which only takes modified UTF-8 and may abort on anything else. */
jstring newJavaString(JNIEnv* env, const char* utf8, size_t length);

#endif //QUICKJS_ANDROID_CONTEXT_H
