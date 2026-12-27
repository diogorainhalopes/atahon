package com.atahon.extensionbridge

import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException

class SizeLimitInterceptorTest {

    /** Answers with [size] bytes, and says so up front only if [declared]. */
    private fun fetch(size: Int, declared: Boolean): Response {
        val client = OkHttpClient.Builder()
            .addInterceptor(SizeLimitInterceptor(1000))
            .addInterceptor { chain ->
                val body = Buffer().write(ByteArray(size)).asResponseBody(null, if (declared) size.toLong() else -1L)
                Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
                    .code(200).message("OK").body(body).build()
            }
            .build()
        return client.newCall(Request.Builder().url("https://example.com/").build()).execute()
    }

    @Test
    fun `lets a response up to the limit through`() {
        assertEquals(1000, fetch(1000, declared = true).body.bytes().size)
        assertEquals(1000, fetch(1000, declared = false).body.bytes().size)
    }

    @Test
    fun `refuses a response that says it is too large`() {
        assertThrows(IOException::class.java) { fetch(1001, declared = true) }
    }

    @Test
    fun `stops a response that does not say how large it is`() {
        val response = fetch(1001, declared = false)
        assertThrows(IOException::class.java) { response.body.bytes() }
    }
}
