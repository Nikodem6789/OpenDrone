package io.github.nikodem6789.opendrone;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;

/**
 * Plays the website when there is internet and downloads a copy meanwhile. Without internet it plays that copy.
 * The copy is served at the website's own address, so settings, medals and the album are the same in both.
 */
public class MainActivity extends Activity {
    private static final String TAG = "OpenDrone", SITE = "https://nikodem6789.github.io/OpenDrone/", COPY = SITE + "offline.html";
    /** How long the website may take to start before the copy is used. */
    private static final int PATIENCE = 12000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private OfflineCopy copy;
    private WebView web;
    private Pads pads;
    private volatile boolean offline;
    /** gone: the page has stopped by itself and has to be started again. */
    private boolean visible, gone;
    /** How often that happened in a row. Static, because every new start makes a new activity. */
    private static int stops;
    private static long lastStop;
    private final Runnable giveUp = () -> started(ok -> { if (!ok) playOffline("The website is not answering. Playing the saved copy"); });

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        copy = new OfflineCopy(this);
        pads = new Pads(this);
        web = buildWebView();
        setContentView(web);
        hideBars();
        if (connected()) {
            web.loadUrl(SITE);
            main.postDelayed(giveUp, PATIENCE);
            download();
        } else {
            playOffline("No internet. Playing the saved copy");
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private WebView buildWebView() {
        WebView w = new WebView(this);
        w.setBackgroundColor(getColor(R.color.ink));
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " OpenDroneApp/1");
        w.addJavascriptInterface(pads, "AndroidPads");
        w.addJavascriptInterface(new Saver(this, t -> main.post(() -> toast(t))), "AndroidSaver");
        w.setDownloadListener((url, agent, disposition, type, length) -> { if (url.startsWith("blob:" + "https://nikodem6789.github.io/")) web.evaluateJavascript(Saver.script(url), null); });
        w.setWebViewClient(new Client());
        return w;
    }

    private final class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest r) {
            if (!offline || !r.isForMainFrame() || !r.getUrl().toString().startsWith(SITE)) return null;
            try {
                return new WebResourceResponse("text/html", "utf-8", copy.open());
            } catch (IOException e) {
                Log.e(TAG, "No saved copy", e);
                return null;
            }
        }

        /** Only the game runs in the app. Links to anywhere else open in the browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (u.toString().startsWith(SITE)) return false;
            if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { toast("No browser found"); }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) playOffline("No internet. Playing the saved copy");
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest r, WebResourceResponse e) {
            if (r.isForMainFrame()) playOffline("The website is not answering. Playing the saved copy");
        }

        /** Android stops the page when it needs the memory, and the page can crash. In the background it waits until you come back. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            Log.w(TAG, detail.didCrash() ? "The page crashed" : "Android stopped the page to free memory");
            gone = true;
            if (visible) startAgain();
            return true;
        }
    }

    /** The game draws less after a crash, so a new start usually helps. If it does not, say so instead of trying forever. */
    private void startAgain() {
        long now = SystemClock.elapsedRealtime();
        stops = now - lastStop < 120_000 ? stops + 1 : 1;
        lastStop = now;
        if (stops < 4) {
            recreate();
            return;
        }
        main.removeCallbacks(giveUp);
        web.destroy();
        web = buildWebView();
        gone = false;
        setContentView(web);
        new AlertDialog.Builder(this).setTitle("OpenDrone keeps stopping").setCancelable(false)
            .setMessage("Close other apps or restart the phone. If it still happens, update Chrome and Android System WebView in the Play Store.")
            .setPositiveButton("Try again", (d, w) -> { stops = 0; recreate(); }).setNegativeButton("Close", (d, w) -> { stops = 0; finish(); }).show();
    }

    private void playOffline(String why) {
        main.removeCallbacks(giveUp);
        if (offline || isDestroyed()) return;
        offline = true;
        Log.i(TAG, why);
        toast(why);
        web.stopLoading();
        web.loadUrl(SITE);
    }

    private void download() {
        new Thread(() -> {
            try {
                boolean fresh = copy.update(COPY);
                Log.i(TAG, fresh ? "Saved a new offline copy" : "Offline copy unchanged");
                if (fresh) main.post(() -> toast("Saved for offline play"));
            } catch (IOException e) {
                Log.i(TAG, "Offline copy not updated: " + e);
            }
        }, "offline-copy").start();
    }

    private boolean connected() {
        ConnectivityManager m = getSystemService(ConnectivityManager.class);
        NetworkCapabilities c = m.getNetworkCapabilities(m.getActiveNetwork());
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private interface Answer { void is(boolean yes); }

    private void started(Answer a) {
        web.evaluateJavascript("!!document.querySelector('.home')", v -> a.is("true".equals(v)));
    }

    /** Sticks, triggers and switches go to the game, not to the buttons on the page. */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        return pads.moved(e) || super.dispatchGenericMotionEvent(e);
    }

    /** Without this, Android treats the B button as Back and closes the app. */
    @SuppressLint("RestrictedApi")
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        return pads.pressed(e) || super.dispatchKeyEvent(e);
    }

    /** Back works like Escape in the game, and closes the app from the home screen. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(()=>{const a=document.querySelector('#app'),p=document.querySelector('.panels');if(!p||(a.dataset.screen==='home'&&!p.childElementCount))return false;"
            + "document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));return true})()", v -> { if (!"true".equals(v)) finish(); });
    }

    private void toast(String t) {
        if (!isDestroyed()) Toast.makeText(this, t, Toast.LENGTH_SHORT).show();
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getDecorView().getWindowInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) hideBars();
    }

    @Override
    protected void onPause() {
        super.onPause();
        visible = false;
        pads.release();
        if (!gone) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        if (gone) startAgain();
        else web.onResume();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacksAndMessages(null);
        pads.close();
        web.destroy();
        super.onDestroy();
    }
}
