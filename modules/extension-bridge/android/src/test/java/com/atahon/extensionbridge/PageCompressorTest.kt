package com.atahon.extensionbridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PageCompressorTest {

    @Test
    fun `makes a wide page as wide as the screen`() {
        assertEquals(1080 to 1620, PageCompressor.targetSize(1600, 2400, 1080))
        assertEquals(800 to 1200, PageCompressor.targetSize(800, 1200, 1080))
    }

    @Test
    fun `leaves a strip that is too tall for WebP alone`() {
        assertNull(PageCompressor.targetSize(1080, 16384, 1080))
    }

    @Test
    fun `never decodes an image that would fill the memory`() {
        assertNull(PageCompressor.targetSize(20_000, 20_000, 1080))
        assertNull(PageCompressor.targetSize(Int.MAX_VALUE, Int.MAX_VALUE, 1080))
    }
}
