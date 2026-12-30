package com.atahon.extensionbridge

import android.graphics.BitmapFactory
import android.media.ExifInterface
import java.io.File

object ImageSize {

    /**
     * Width and height as the image is shown, read without decoding it. Null when Android cannot
     * tell, for example for a format it does not know.
     */
    fun of(file: File): Pair<Int, Int>? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val orientation = runCatching {
            ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
        }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
        return asShown(bounds.outWidth, bounds.outHeight, orientation)
    }

    /** Photos can be stored on their side, with a note to turn them. */
    internal fun asShown(width: Int, height: Int, orientation: Int): Pair<Int, Int> = when (orientation) {
        ExifInterface.ORIENTATION_TRANSPOSE,
        ExifInterface.ORIENTATION_ROTATE_90,
        ExifInterface.ORIENTATION_TRANSVERSE,
        ExifInterface.ORIENTATION_ROTATE_270 -> height to width
        else -> width to height
    }
}
