package com.atahon.extensionbridge

import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.ForwardingSource
import okio.buffer
import java.io.IOException

/**
 * Stops a response that is larger than [maxBytes], so a site cannot fill the memory or the storage.
 * Add it before other interceptors: it then counts what they decompressed, not what was sent.
 */
class SizeLimitInterceptor(private val maxBytes: Long) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        if (response.code == 101) return response // A web socket has no body.

        val body = response.body
        if (body.contentLength() > maxBytes) {
            response.close()
            throw tooLarge()
        }
        val limited = object : ForwardingSource(body.source()) {
            private var total = 0L

            override fun read(sink: Buffer, byteCount: Long): Long {
                val read = super.read(sink, byteCount)
                if (read > 0) total += read
                if (total > maxBytes) throw tooLarge()
                return read
            }
        }
        return response.newBuilder()
            .body(limited.buffer().asResponseBody(body.contentType(), body.contentLength()))
            .build()
    }

    private fun tooLarge() = IOException("The server sent more than ${maxBytes / (1024 * 1024)} MB, so Atahon stopped.")
}
