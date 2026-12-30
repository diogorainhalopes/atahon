package com.atahon.extensionbridge

import org.junit.Assert.assertEquals
import org.junit.Test

class LoggerTest {

    @Test
    fun `leaves out addresses but says which site it was`() {
        assertEquals(
            "getPageList failed\nHTTP 404 (https://site.example/…) from \"http://cdn.example:8080/…\"\n\tat a.b(C.kt:1)",
            Logger.withoutAddresses(
                "getPageList failed\nHTTP 404 (https://site.example/manga/1?q=2) from \"http://cdn.example:8080/1.jpg\"\n\tat a.b(C.kt:1)",
            ),
        )
    }
}
