package com.shreeprasad.admin

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Keeps a lightweight local-network WebSocket open to /ws/admin so the owner
 * receives native Android notifications with sound & vibration for new orders
 * and waiter requests without internet or Firebase.
 */
class OrderAlertService : Service() {

    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private var webSocket: WebSocket? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var destroyed = false
    private val seenOrderIds = HashSet<Int>()

    override fun onCreate() {
        super.onCreate()
        createChannels()
        startForeground(1, buildServiceNotification())
        connectWebSocket()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_RECONNECT) {
            webSocket?.close(1000, "reconnect")
            connectWebSocket()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        destroyed = true
        mainHandler.removeCallbacksAndMessages(null)
        webSocket?.close(1000, "stopped")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun getBaseServerUrl(): String {
        val prefs = getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(MainActivity.KEY_SERVER_URL, MainActivity.DEFAULT_SERVER_URL)
            ?.trimEnd('/') ?: MainActivity.DEFAULT_SERVER_URL
    }

    private fun connectWebSocket() {
        if (destroyed) return
        val base = getBaseServerUrl()
        val wsUrl = base.replaceFirst("http://", "ws://").replaceFirst("https://", "wss://") + "/ws/admin"
        val req = Request.Builder().url(wsUrl).build()

        webSocket = client.newWebSocket(req, object : WebSocketListener() {
            override fun onMessage(ws: WebSocket, text: String) {
                try {
                    val json = JSONObject(text)
                    when (json.optString("event")) {
                        "order_created" -> {
                            val data = json.optJSONObject("data") ?: return
                            val orderId = data.optInt("id", -1)
                            if (orderId > 0 && !seenOrderIds.add(orderId)) return
                            val tbl = if (data.isNull("table_number")) "Walk-in" else "Table ${data.optInt("table_number")}"
                            val code = data.optString("order_code", "")
                            val total = data.optString("total_amount", "")
                            showOrderNotification(
                                id = 1000 + (orderId.coerceAtLeast(1) % 5000),
                                title = "New Order — $tbl",
                                body = "Order $code  •  ₹$total"
                            )
                        }
                        "waiter_request_created" -> {
                            val data = json.optJSONObject("data") ?: return
                            val tbl = data.optInt("table_number", 0)
                            val reqType = data.optString("request_type", "assistance").replace("_", " ")
                            showOrderNotification(
                                id = 7000 + data.optInt("id", 1) % 1000,
                                title = "Table $tbl Request",
                                body = reqType.replaceFirstChar { it.uppercase() }
                            )
                        }
                    }
                } catch (_: Exception) {
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                scheduleReconnect()
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        if (destroyed) return
        mainHandler.removeCallbacksAndMessages(null)
        mainHandler.postDelayed({ connectWebSocket() }, 4000)
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)

            val serviceChannel = NotificationChannel(
                CHANNEL_SERVICE,
                "Local Wi-Fi Connection",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(serviceChannel)

            val soundUri = Uri.parse("android.resource://$packageName/${R.raw.new_order}")
            val audioAttrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()

            val alertChannel = NotificationChannel(
                CHANNEL_ORDERS,
                "New Orders & Table Alerts",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                enableVibration(true)
                setSound(soundUri, audioAttrs)
            }
            nm.createNotificationChannel(alertChannel)
        }
    }

    private fun buildServiceNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_SERVICE)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Shree Krupa Khanaval")
            .setContentText("Connected on restaurant Wi-Fi for live orders")
            .setContentIntent(openIntent)
            .setOngoing(true)
            .build()
    }

    private fun showOrderNotification(id: Int, title: String, body: String) {
        val openIntent = PendingIntent.getActivity(
            this, id, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val soundUri = Uri.parse("android.resource://$packageName/${R.raw.new_order}")
        val notif = NotificationCompat.Builder(this, CHANNEL_ORDERS)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setSound(soundUri)
            .setVibrate(longArrayOf(0, 250, 120, 250))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()
        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(id, notif)
    }

    companion object {
        const val ACTION_RECONNECT = "com.shreeprasad.admin.RECONNECT"
        const val CHANNEL_SERVICE = "sp_admin_service"
        const val CHANNEL_ORDERS = "sp_admin_orders"
    }
}
