package net.navcom.p50;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Locale;

/** Quello che il browser dentro l'app non sa fare da solo: voce, appunti, salvataggio file. Usato da assets/app/shim.js. */
final class NativeApi {
    private final MainActivity act;
    private final Bridge bridge;
    private TextToSpeech tts;
    private volatile boolean ttsReady;

    NativeApi(MainActivity act, Bridge bridge) {
        this.act = act;
        this.bridge = bridge;
        tts = new TextToSpeech(act.getApplicationContext(), st -> {
            if (st == TextToSpeech.SUCCESS) {
                int r = tts.setLanguage(Locale.ITALY);
                ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
                if (!ttsReady) ttsReady = tts.setLanguage(Locale.getDefault()) >= 0;
            }
        });
    }

    void shutdown() { try { tts.shutdown(); } catch (RuntimeException ignored) { } }

    @JavascriptInterface public boolean ttsReady() { return ttsReady; }

    @JavascriptInterface public void speak(String text, String lang, float rate, boolean flush) {
        if (!ttsReady || text == null) return;
        try {
            if (lang != null && !lang.isEmpty()) tts.setLanguage(Locale.forLanguageTag(lang));
            tts.setSpeechRate(rate > 0 ? rate : 1f);
            tts.speak(text, flush ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, "navcom" + System.nanoTime());
        } catch (RuntimeException ignored) { }
    }

    @JavascriptInterface public void stopSpeak() { try { tts.stop(); } catch (RuntimeException ignored) { } }

    @JavascriptInterface public boolean speaking() { try { return tts.isSpeaking(); } catch (RuntimeException e) { return false; } }

    @JavascriptInterface public String clipboardRead() {
        final String[] out = {""};
        final Object lock = new Object();
        act.runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
                ClipData c = cm.getPrimaryClip();
                if (c != null && c.getItemCount() > 0) {
                    CharSequence t = c.getItemAt(0).coerceToText(act);
                    out[0] = t == null ? "" : t.toString();
                }
            } catch (RuntimeException ignored) { }
            synchronized (lock) { lock.notifyAll(); }
        });
        synchronized (lock) { try { lock.wait(1500); } catch (InterruptedException ignored) { } }
        return out[0];
    }

    @JavascriptInterface public void clipboardWrite(String s) {
        act.runOnUiThread(() -> {
            try {
                ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("NAVCOM", s == null ? "" : s));
            } catch (RuntimeException ignored) { }
        });
    }

    /** Salva un file (backup JSON, export) nella cartella Download del tablet. */
    @JavascriptInterface public String saveFile(String name, String mime, String b64) {
        String safe = (name == null || name.isEmpty() ? "navcom.dat" : name).replaceAll("[\\\\/:*?\"<>|]", "_");
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NAVCOM");
                Uri u = act.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new IllegalStateException("MediaStore");
                try (OutputStream o = act.getContentResolver().openOutputStream(u)) { o.write(data); }
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "NAVCOM");
                if (!dir.exists() && !dir.mkdirs()) dir = act.getExternalFilesDir(null);
                try (OutputStream o = new FileOutputStream(new File(dir, safe))) { o.write(data); }
            }
            act.runOnUiThread(() -> act.toast("Salvato in Download/NAVCOM/" + safe));
            return "ok";
        } catch (Exception e) {
            act.runOnUiThread(() -> act.toast("Non riesco a salvare " + safe + ": " + e.getMessage()));
            return "errore";
        }
    }

    @JavascriptInterface public String stato() {
        String hp = bridge.hostPort();
        return "{\"stato\":\"" + bridge.stato().name().toLowerCase(Locale.ROOT) + "\",\"pc\":" + (hp == null ? "null" : "\"" + hp + "\"")
            + ",\"versione\":\"" + act.version() + "\"}";
    }

    @JavascriptInterface public void cercaPc() { bridge.searchNow(); }
}
