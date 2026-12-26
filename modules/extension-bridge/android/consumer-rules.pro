# Extensions are separate programs that call these classes from the app by name. R8 cannot see
# those calls, so nothing here may be removed or renamed.
-dontobfuscate

# Injekt finds what it was asked for by its generic type, and serialization reads annotations.
-keepattributes Signature,InnerClasses,EnclosingMethod,Exceptions,*Annotation*
-keep class com.atahon.extensionbridge.** { *; }

-keep class eu.kanade.tachiyomi.** { *; }
-keep class keiyoushi.** { *; }
-keep class uy.kohesive.injekt.** { *; }
-keep class app.cash.quickjs.** { *; }
-keep class okhttp3.** { *; }
-keep class okio.** { *; }
-keep class com.squareup.zstd.** { *; }
-keep class org.brotli.** { *; }
-keep class org.jsoup.** { *; }
-keep class rx.** { *; }
-keep class io.reactivex.** { *; }
-keep class kotlin.** { *; }
-keep class kotlinx.coroutines.** { *; }
-keep class kotlinx.serialization.** { *; }
-keep class androidx.preference.** { *; }

-dontwarn sun.misc.**
-dontwarn com.google.re2j.**
