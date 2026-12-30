package com.atahon.extensionbridge

import android.media.ExifInterface
import org.junit.Assert.assertEquals
import org.junit.Test

class ImageSizeTest {

    @Test
    fun `an image on its side is as wide as it is stored high`() {
        assertEquals(600 to 800, ImageSize.asShown(800, 600, ExifInterface.ORIENTATION_ROTATE_90))
        assertEquals(600 to 800, ImageSize.asShown(800, 600, ExifInterface.ORIENTATION_ROTATE_270))
    }

    @Test
    fun `other images keep their size`() {
        assertEquals(800 to 600, ImageSize.asShown(800, 600, ExifInterface.ORIENTATION_NORMAL))
        assertEquals(800 to 600, ImageSize.asShown(800, 600, ExifInterface.ORIENTATION_ROTATE_180))
        assertEquals(800 to 600, ImageSize.asShown(800, 600, ExifInterface.ORIENTATION_UNDEFINED))
    }
}
