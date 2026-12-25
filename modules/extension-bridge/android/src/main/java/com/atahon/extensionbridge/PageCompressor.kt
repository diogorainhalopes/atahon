package com.atahon.extensionbridge

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.ByteArrayOutputStream

object PageCompressor {
    // The format cannot store a longer side.
    private const val WEBP_MAX_SIDE = 16383

    /**
     * [image] as WebP, no wider than [maxWidth] pixels. Null when the original should be kept: it
     * is too tall for WebP, animated, already smaller, or could not be converted.
     */
    fun compress(image: ByteArray, quality: Int, maxWidth: Int): ByteArray? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(image, 0, image.size, bounds)
        if (bounds.outWidth <= 0) throw ExtensionException("The source did not send an image for this page.")
        if (bounds.outMimeType == "image/gif") return null

        val width = if (maxWidth > 0) minOf(bounds.outWidth, maxWidth) else bounds.outWidth
        val height = (bounds.outHeight.toLong() * width / bounds.outWidth).toInt().coerceAtLeast(1)
        if (maxOf(width, height) > WEBP_MAX_SIDE) return null

        return try {
            encode(image, width, height, quality)?.takeIf { it.size < image.size }
        } catch (e: OutOfMemoryError) {
            Logger.w("PageCompressor", "Not enough memory to compress a ${bounds.outWidth}x${bounds.outHeight} page")
            null
        }
    }

    private fun encode(image: ByteArray, width: Int, height: Int, quality: Int): ByteArray? {
        val raw = BitmapFactory.decodeByteArray(image, 0, image.size) ?: return null
        try {
            val bitmap = if (raw.width == width) raw else Bitmap.createScaledBitmap(raw, width, height, true)
            try {
                val format = if (android.os.Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY
                else @Suppress("DEPRECATION") Bitmap.CompressFormat.WEBP
                val out = ByteArrayOutputStream(image.size)
                return if (bitmap.compress(format, quality, out)) out.toByteArray() else null
            } finally {
                if (bitmap !== raw) bitmap.recycle()
            }
        } finally {
            raw.recycle()
        }
    }
}
