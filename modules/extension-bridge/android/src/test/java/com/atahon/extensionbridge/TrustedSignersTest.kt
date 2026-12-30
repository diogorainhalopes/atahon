package com.atahon.extensionbridge

import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class TrustedSignersTest {

    private val signer = "9add655a".repeat(8)
    private val other = "0badc0de".repeat(8)

    @Test
    fun `accepts the key that the repository publishes`() {
        TrustedSigners.requireExpected(signer, published = signer, installed = null)
        val withColons = signer.uppercase().chunked(2).joinToString(":")
        TrustedSigners.requireExpected(signer, published = withColons, installed = signer)
    }

    @Test
    fun `accepts a repository that publishes no key`() {
        TrustedSigners.requireExpected(signer, published = null, installed = null)
    }

    @Test
    fun `refuses another key than the repository publishes`() {
        assertThrows(ExtensionException::class.java) { TrustedSigners.requireExpected(signer, published = other, installed = null) }
        assertThrows(ExtensionException::class.java) { TrustedSigners.requireExpected(signer, published = "", installed = null) }
    }

    @Test
    fun `refuses an update from someone else, even with the published key`() {
        assertThrows(ExtensionException::class.java) { TrustedSigners.requireExpected(signer, published = signer, installed = other) }
    }

    @Test
    fun `asks about a signer who is not trusted, whoever was expected`() {
        assertTrue(TrustedSigners.mustAsk(signer, trusted = false, expected = null))
        assertTrue(TrustedSigners.mustAsk(signer, trusted = false, expected = signer))
    }

    @Test
    fun `asks about a trusted signer who is not the expected one`() {
        assertTrue(TrustedSigners.mustAsk(signer, trusted = true, expected = other))
        assertFalse(TrustedSigners.mustAsk(signer, trusted = true, expected = signer))
        assertFalse(TrustedSigners.mustAsk(signer, trusted = true, expected = null))
    }
}
