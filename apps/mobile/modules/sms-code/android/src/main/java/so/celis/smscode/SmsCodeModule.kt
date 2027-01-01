package so.celis.smscode

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val CONSENT_REQUEST = 7243
private const val MESSAGE_EVENT = "onMessage"

/**
 * Google's SMS User Consent API: when a message with a code arrives, Android asks the user whether
 * this app may read that one message. Needs no permission. Google listens for five minutes.
 */
class SmsCodeModule : Module() {
  private var receiver: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("SmsCode")

    Events(MESSAGE_EVENT)

    AsyncFunction("start") {
      stopListening()
      listen()
    }

    AsyncFunction("stop") {
      stopListening()
    }

    OnActivityResult { _, result ->
      if (result.requestCode == CONSENT_REQUEST && result.resultCode == Activity.RESULT_OK) {
        val text = result.data?.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE)
        if (text != null) sendEvent(MESSAGE_EVENT, mapOf("text" to text))
      }
    }

    OnDestroy {
      stopListening()
    }
  }

  private fun listen() {
    val context = appContext.reactContext ?: return
    val newReceiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) = askUser(intent)
    }
    // Only Google Play services hold this permission, so no other app can send us an "SMS".
    ContextCompat.registerReceiver(
      context,
      newReceiver,
      IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
      SmsRetriever.SEND_PERMISSION,
      null,
      ContextCompat.RECEIVER_EXPORTED
    )
    receiver = newReceiver
    // Fails on phones without Google Play services. People type the code there.
    SmsRetriever.getClient(context).startSmsUserConsent(null)
  }

  @Suppress("DEPRECATION") // The typed versions need Android 13.
  private fun askUser(intent: Intent) {
    if (intent.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
    val status = intent.extras?.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
    if (status.statusCode != CommonStatusCodes.SUCCESS) return
    val question = intent.getParcelableExtra<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT) ?: return
    try {
      appContext.currentActivity?.startActivityForResult(question, CONSENT_REQUEST)
    } catch (_: ActivityNotFoundException) {
      // Nothing to ask with: the code can still be typed.
    }
  }

  private fun stopListening() {
    receiver?.let { appContext.reactContext?.unregisterReceiver(it) }
    receiver = null
  }
}
