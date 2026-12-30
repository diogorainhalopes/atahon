cmake_minimum_required(VERSION 3.22.1)
project(quickjs C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)

if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

add_library(quickjs SHARED
  quickjs-ng/dtoa.c
  quickjs-ng/libregexp.c
  quickjs-ng/libunicode.c
  quickjs-ng/quickjs.c
  Context.cpp
  ExceptionThrowers.cpp
  JavaMethodProxy.cpp
  JavaObjectProxy.cpp
  JsMethodProxy.cpp
  JsObjectProxy.cpp
  quickjs-jni.cpp
)

target_compile_definitions(quickjs PRIVATE _GNU_SOURCE QUICKJS_NG_BUILD)
target_compile_options(quickjs PRIVATE -fvisibility=hidden -funsigned-char)

if(ANDROID)
  target_compile_options(quickjs PRIVATE -ffunction-sections -fdata-sections)
  # Newer phones use memory pages of 16 KB. The rest keeps out what is not used.
  target_link_options(quickjs PRIVATE
    -Wl,-z,max-page-size=16384 -Wl,--gc-sections -Wl,--exclude-libs,ALL)
else()
  # Built for this computer, for the unit tests.
  target_include_directories(quickjs PRIVATE ${JNI_INCLUDES})
  target_link_libraries(quickjs PRIVATE m pthread)
endif()
