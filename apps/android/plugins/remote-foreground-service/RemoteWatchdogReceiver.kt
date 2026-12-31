package io.github.liguobao.dshremote

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Wakes the process while the connection service owns a wake lock.
 * An alarm can run when OEM power management has frozen the JS timer queue;
 * the service re-arms the next wake-up. No connection work happens here.
 */
class RemoteWatchdogReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != RemoteForegroundService.ACTION_WATCHDOG) return
    RemoteForegroundService.watchdog()
  }
}
