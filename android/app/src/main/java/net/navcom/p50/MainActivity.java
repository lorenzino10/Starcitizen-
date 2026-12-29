package net.navcom.p50;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.IOException;

/** NAVCOM P50: una sola finestra a tutto schermo con dentro NAVCOM. */
public class MainActivity extends Activity {
    static final String HOME = "http://127.0.0.1:" + LocalServer.PORT + "/";
    private static final int FILE_REQ = 7;

    private static LocalServer server;  // uno solo per tutta l'app
    private static Bridge bridge;

    private WebView web;
    private TextView badge;
    private NativeApi api;
    private ValueCallback<Uri[]> fileCb;
    private boolean askedLogin;
    private Bridge.Stato lastStato;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        startBackend(getApplicationContext());

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#05090c"));
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        badge = new TextView(this);
        badge.setTextSize(13);
        badge.setTypeface(android.graphics.Typeface.MONOSPACE, android.graphics.Typeface.BOLD);
        badge.setPadding(dp(10), dp(4), dp(10), dp(4));
        badge.setAlpha(0.85f);
        FrameLayout.LayoutParams bl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
        bl.setMargins(0, dp(4), dp(4), 0);
        root.addView(badge, bl);
        badge.setOnClickListener(v -> menu());
        setContentView(root);
        immersive();

        setupWeb();
        bridge.setListener(b -> runOnUiThread(this::onBridge));
        onBridge();
        if (state != null) web.restoreState(state);
        if (web.getUrl() == null) web.loadUrl(HOME);
    }

    static synchronized void startBackend(Context app) {
        if (server != null) return;
        SharedPreferences prefs = app.getSharedPreferences("navcom", Context.MODE_PRIVATE);
        bridge = new Bridge(new Bridge.Store() {
            public String get() { return prefs.getString("ponte", null); }
            public void put(String hp) { prefs.edit().putString("ponte", hp).apply(); }
        }, () -> {
            try { return CookieManager.getInstance().getCookie(HOME); } catch (RuntimeException e) { return null; }
        });
        server = new LocalServer(path -> {
            try { return app.getAssets().open("site/" + path); } catch (IOException e) {
                if (path.startsWith("__app/")) try { return app.getAssets().open("app/" + path.substring(6)); } catch (IOException e2) { return null; }
                return null;
            }
        }, bridge);
        try { server.start(); } catch (IOException e) { /* porta occupata: un'altra copia gia' attiva */ }
        bridge.start();
    }

    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setSupportMultipleWindows(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " NAVCOM-P50/" + version());
        web.setBackgroundColor(Color.parseColor("#05090c"));
        WebView.setWebContentsDebuggingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);

        api = new NativeApi(this, bridge);
        web.addJavascriptInterface(api, "NavcomApp");

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("127.0.0.1".equals(u.getHost())) return false;
                openOutside(u);
                return true;
            }
            @Override public void onPageFinished(WebView v, String url) {
                CookieManager.getInstance().flush();
                if (url != null && url.startsWith(HOME) && !url.contains("/accedi")) bridge.recheck();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    Intent i = p.createIntent();
                    if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(i, FILE_REQ);
                } catch (ActivityNotFoundException e) {
                    fileCb = null;
                    toast("Nessuna app per scegliere i file");
                    return false;
                }
                return true;
            }
        });
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            if (url.startsWith("http://127.0.0.1")) web.evaluateJavascript("window.__navcomSave&&window.__navcomSave(" + jsStr(url) + ")", null);
            else openOutside(Uri.parse(url));
        });
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_REQ && fileCb != null) {
            Uri[] r = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    r = new Uri[n];
                    for (int i = 0; i < n; i++) r[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) r = new Uri[]{data.getData()};
            }
            fileCb.onReceiveValue(r);
            fileCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    // ---------------------------------------------------------------- pallino PC / OFFLINE

    private void onBridge() {
        Bridge.Stato st = bridge.stato();
        int col;
        String t;
        switch (st) {
            case PC: col = 0xff35e6b4; t = "● PC"; break;
            case ENTRA: col = 0xfff2a83a; t = "● PC: ENTRA"; break;
            case CERCO: col = 0xff8aa0a8; t = "◌ CERCO PC"; break;
            default: col = 0xff5d6b70; t = "○ SENZA PC"; break;
        }
        badge.setText(t);
        badge.setTextColor(col);
        GradientDrawable g = new GradientDrawable();
        g.setColor(0xcc05090c);
        g.setStroke(dp(1), col);
        g.setCornerRadius(dp(6));
        badge.setBackground(g);
        if (lastStato != null && lastStato != st) {
            if (st == Bridge.Stato.PC) toast("PC collegato: dati dal vivo e tasti della plancia attivi");
            if (lastStato == Bridge.Stato.PC && st != Bridge.Stato.PC) toast("PC perso: NAVCOM continua senza dati dal vivo");
        }
        if (st == Bridge.Stato.ENTRA && !askedLogin) {
            askedLogin = true;
            new AlertDialog.Builder(this)
                .setTitle("PC trovato")
                .setMessage("Ho trovato NAVCOM sul PC (" + bridge.hostPort() + ").\nPer i dati dal vivo il tablet deve entrare una volta con la parola di telemetria\\dati\\parola.txt.")
                .setPositiveButton("Entra ora", (d, w) -> web.loadUrl(HOME + "accedi"))
                .setNegativeButton("Dopo", null)
                .show();
        }
        lastStato = st;
    }

    private void menu() {
        String hp = bridge.hostPort();
        String stato = bridge.alive() ? (bridge.logged() ? "collegato" : "trovato, manca la parola") : "non trovato";
        String[] voci = {
            "Cerca il PC adesso",
            "Scrivi l'indirizzo del PC…",
            "Entra nel ponte (parola)",
            "Ricarica la pagina",
            "Torna all'inizio di NAVCOM",
            "Info app"
        };
        new AlertDialog.Builder(this)
            .setTitle("PC: " + stato + (hp != null ? "  (" + hp + ")" : ""))
            .setItems(voci, (d, w) -> {
                switch (w) {
                    case 0: bridge.searchNow(); toast("Cerco il PC sul Wi-Fi…"); break;
                    case 1: askAddress(); break;
                    case 2: web.loadUrl(HOME + "accedi"); break;
                    case 3: web.reload(); break;
                    case 4: web.loadUrl(HOME); break;
                    default: info();
                }
            })
            .show();
    }

    private void askAddress() {
        EditText e = new EditText(this);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        e.setHint("192.168.1.26");
        if (bridge.hostPort() != null) e.setText(bridge.hostPort().replace(":" + Bridge.BRIDGE_PORT, ""));
        new AlertDialog.Builder(this)
            .setTitle("Indirizzo del PC")
            .setMessage("Lo stampa la finestra del ponte sul Titan (es. 192.168.1.26). Di solito non serve: lo cerco da solo.")
            .setView(e)
            .setPositiveButton("Usa", (d, w) -> { bridge.setManual(e.getText().toString()); toast("Provo " + e.getText()); })
            .setNegativeButton("Annulla", null)
            .show();
    }

    private void info() {
        new AlertDialog.Builder(this)
            .setTitle("NAVCOM P50 " + version())
            .setMessage("NAVCOM completo dentro l'app: funziona anche a PC spento (mappe, piani di volo, missioni, flotta, negozio).\n\n"
                + "Con il PC acceso sullo stesso Wi-Fi arrivano i dati dal vivo del gioco e i tasti della plancia, tramite il ponte (porta 8765).\n\n"
                + "I tuoi dati (piani, navi, appunti) restano in questo tablet. App non ufficiale, nessun legame con CIG.")
            .setPositiveButton("OK", null)
            .show();
    }

    // ---------------------------------------------------------------- varie

    String version() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
    }

    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    private void openOutside(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { toast("Nessuna app per aprire " + u); }
    }

    static String jsStr(String s) {
        return "'" + s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n") + "'";
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) immersive(); }

    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // non chiudo NAVCOM per sbaglio
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }

    @Override protected void onResume() { super.onResume(); immersive(); bridge.recheck(); }

    @Override protected void onDestroy() {
        bridge.setListener(null);
        if (api != null) api.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }

}
