package com.atahon.extensionbridge

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/**
 * Makes links work when Android has closed the app but kept it in Recents. It then restores the
 * activity with its old intent and delivers the link right after, while React Native reads the
 * link from the activity's intent.
 */
class ExtensionBridgePackage : Package {
    override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
        listOf(object : ReactActivityLifecycleListener {
            private var activity = WeakReference<Activity>(null)

            override fun onCreate(activity: Activity?, savedInstanceState: Bundle?) {
                this.activity = WeakReference(activity)
            }

            override fun onNewIntent(intent: Intent?): Boolean {
                if (intent != null) activity.get()?.intent = intent
                return false
            }
        })
}
