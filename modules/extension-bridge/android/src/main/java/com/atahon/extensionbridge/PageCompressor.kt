package com.atahon.extensionbridge

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.ByteArrayOutputStream

object PageCompressor {
    // The format cannot store a longer side.
    private const val WEBP_MAX_SIDE = 16383

    // A small file can hold a huge image. At 4 bytes a pixel, this many already take 200 MB.
    private const val MAX_PIXELS = 50_000_000L

    /** Width and height to save a page with, or null when it is too large to convert. */
    internal fun targetSize(width: Int, height: Int, maxWidth: Int): Pair<Int, Int>? {
        if (width.toLong() * height > MAX_PIXELS) return null
        val newWidth = if (maxWidth > 0) minOf(width, maxWidth) else width
        val newHeight = (height.toLong() * newWidth / width).toInt().coerceAtLeast(1)
        return if (maxOf(newWidth, newHeight) > WEBP_MAX_SIDE) null else newWidth to newHeight
    }

    /**
     * [image] as WebP, no wider than [maxWidth] pixels. Null when the original should be kept: it
     * is too large to convert, animated, already smaller, or could not be converted.
     */
    fun compress(image: ByteArray, quality: Int, maxWidth: Int): ByteArray? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(image, 0, image.size, bounds)
        if (bounds.outWidth <= 0) throw ExtensionException("The source did not send an image for this page.")
        if (bounds.outMimeType == "image/gif") return null

        val (width, height) = targetSize(bounds.outWidth, bounds.outHeight, maxWidth) ?: return null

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
