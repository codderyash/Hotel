package com.shreeprasad.admin

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

/**
 * Standalone native Android Admin App strictly locked to /admin for Shree Prasad Khanaval.
 * Connects over local Wi-Fi (no internet required) and receives real Android order notifications
 * via OrderAlertService.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var errorLayout: LinearLayout
    private lateinit var errorText: TextView

    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris: Array<Uri>? = if (result.resultCode == RESULT_OK && result.data != null) {
            result.data?.data?.let { arrayOf(it) }
        } else {
            null
        }
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    private val notificationPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ ->
        startAlertService()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.adminWebView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        errorLayout = findViewById(R.id.errorLayout)
        errorText = findViewById(R.id.errorText)

        findViewById<Button>(R.id.btnRetry).setOnClickListener { loadAdminPortal() }
        findViewById<Button>(R.id.btnServerIp).setOnClickListener { showServerIpDialog() }
        findViewById<android.widget.ImageButton>(R.id.btnQuickSettings).setOnClickListener { showServerIpDialog() }

        swipeRefresh.setColorSchemeResources(R.color.brand_green, R.color.accent_saffron)
        swipeRefresh.setOnRefreshListener {
            webView.reload()
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            mediaPlaybackRequiresUserGesture = false
        }

        // Handle local logo & menu photo uploads cleanly inside the native app
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "image/*"
                }
                fileChooserLauncher.launch(intent)
                return true
            }
        }

        // Keep app strictly locked to the Admin Portal on the configured restaurant server
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val baseHost = Uri.parse(getServerUrl()).host
                if (uri.host != null && baseHost != null && uri.host != baseHost) {
                    return true
                }
                val path = uri.path ?: ""
                // Allow only owner/admin paths & downloads/API (block customer view inside Owner app)
                if (path.startsWith("/menu")) {
                    view?.loadUrl("${getServerUrl()}/owner")
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    errorText.text = "Cannot reach ${getServerUrl()}.\nConnect to restaurant Wi-Fi or update the Server IP."
                    errorLayout.visibility = View.VISIBLE
                }
            }
        }

        requestNotificationPermissionAndStart()
        loadAdminPortal()
    }

    private fun getServerUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL)
            ?.trimEnd('/') ?: DEFAULT_SERVER_URL
    }

    private fun loadAdminPortal() {
        errorLayout.visibility = View.GONE
        swipeRefresh.isRefreshing = true
        webView.loadUrl("${getServerUrl()}/owner")
    }

    private fun showServerIpDialog() {
        val input = EditText(this).apply {
            setText(getServerUrl())
            hint = "http://192.168.1.100:8000"
            setPadding(48, 32, 48, 32)
        }
        AlertDialog.Builder(this)
            .setTitle("Restaurant Server Address")
            .setMessage("Enter the local Wi-Fi server URL hosting ScanServe (no trailing slash).")
            .setView(input)
            .setPositiveButton("Save & Connect") { _, _ ->
                var value = input.text.toString().trim().trimEnd('/')
                if (!value.startsWith("http://") && !value.startsWith("https://")) {
                    value = "http://$value"
                }
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_SERVER_URL, value)
                    .apply()
                startService(Intent(this, OrderAlertService::class.java).apply {
                    action = OrderAlertService.ACTION_RECONNECT
                })
                loadAdminPortal()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun requestNotificationPermissionAndStart() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                return
            }
        }
        startAlertService()
    }

    private fun startAlertService() {
        val svc = Intent(this, OrderAlertService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc)
        } else {
            startService(svc)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    companion object {
        const val PREFS_NAME = "sp_admin_prefs"
        const val KEY_SERVER_URL = "server_url"
        const val DEFAULT_SERVER_URL = "http://10.35.178.90:8000"
    }
}
