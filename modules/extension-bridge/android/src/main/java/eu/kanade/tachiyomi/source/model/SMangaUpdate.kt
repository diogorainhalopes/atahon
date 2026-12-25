package eu.kanade.tachiyomi.source.model

/** What library 1.6 sources return from `getMangaUpdate`: details, chapters, or both. */
class SMangaUpdate(val manga: SManga, val chapters: List<SChapter>)
