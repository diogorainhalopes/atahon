package com.atahon.extensionbridge

import android.content.Context
import android.os.Build
import android.view.KeyEvent
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/**
 * Tells a React Native `Modal` that Escape was pressed.
 *
 * Android cancels a dialog when Escape goes down. React Native only listens for the key coming up,
 * so the window was gone and the app never heard of it. This takes the key before the dialog does.
 */
class EscapeKeyModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("EscapeKey")
        View(EscapeKeyView::class) {
            Events("onEscape")
        }
    }
}

class EscapeKeyView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    private val onEscape by EventDispatcher<Unit>()

    init {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // Asked only when nothing in the window used the key, and without needing focus.
            // Whoever takes the key going down is also the only one told that it came up.
            addOnUnhandledKeyEventListener { _, event ->
                if (event.keyCode != KeyEvent.KEYCODE_ESCAPE) return@addOnUnhandledKeyEventListener false
                if (event.action == KeyEvent.ACTION_UP && !event.isCanceled) onEscape(Unit)
                true
            }
        }
    }
}
