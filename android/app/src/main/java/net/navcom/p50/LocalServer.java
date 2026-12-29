package net.navcom.p50;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Server interno dell'app su 127.0.0.1:8766 (solo Java puro: si prova anche fuori da Android).
 * - tutto il sito NAVCOM viene dai file dentro l'app (funziona a PC spento);
 * - /api/*, /accedi e /esci passano al ponte sul PC (byte per byte, anche il flusso SSE e i POST);
 * - /data/* viene dal ponte quando risponde (dati piu' freschi), altrimenti dai file dell'app.
 * Stessa origine sempre: piani, flotta e appunti nel localStorage restano gli stessi a PC acceso o spento.
 */
public final class LocalServer {
    public static final int PORT = 8766;
    public static final String SHIM = "<script src=\"/__app/shim.js\"></script>";

    /** File del sito: null se non c'e'. */
    public interface Files { InputStream open(String path) throws IOException; }

    /** Dove sta il ponte: null se il PC non e' stato trovato o non risponde. */
    public interface Target { String bridgeHostPort(); }

    private final Files files;
    private final Target target;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private volatile ServerSocket server;

    public LocalServer(Files files, Target target) { this.files = files; this.target = target; }

    public synchronized void start() throws IOException {
        if (server != null && !server.isClosed()) return;
        ServerSocket ss = new ServerSocket();
        ss.setReuseAddress(true);
        ss.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 64);
        server = ss;
        Thread t = new Thread(() -> {
            while (!ss.isClosed()) {
                try { Socket c = ss.accept(); pool.execute(() -> handle(c)); } catch (IOException e) { /* chiuso */ }
            }
        }, "navcom-server");
        t.setDaemon(true);
        t.start();
    }

    public synchronized void stop() { try { if (server != null) server.close(); } catch (IOException ignored) { } }

    // ---------------------------------------------------------------- richieste

    private void handle(Socket c) {
        try {
            c.setSoTimeout(20000);
            InputStream in = c.getInputStream();
            byte[] head = readHead(in);
            if (head == null) { c.close(); return; }
            String headStr = new String(head, StandardCharsets.ISO_8859_1);
            String line = headStr.substring(0, Math.max(0, headStr.indexOf("\r\n")));
            String[] p = line.split(" ");
            if (p.length < 3) { c.close(); return; }
            String method = p[0].toUpperCase(Locale.ROOT), uri = p[1];
            String path = uri.contains("?") ? uri.substring(0, uri.indexOf('?')) : uri;
            OutputStream out = c.getOutputStream();

            if (path.startsWith("/api/") || path.equals("/accedi") || path.equals("/esci")) {
                String hp = target.bridgeHostPort();
                if (hp == null || !proxy(c, in, headStr, hp, false)) {
                    if (path.equals("/accedi") && method.equals("GET")) {
                        sendText(out, 200, "text/html; charset=utf-8", PAGINA_SPENTO);
                    } else {
                        sendText(out, 503, "application/json; charset=utf-8",
                            "{\"errore\":\"PC non trovato\",\"messaggio\":\"Il tablet non trova il ponte sul PC: accendi NAVCOM sul Titan (stesso Wi-Fi). Tocca il pallino in alto a destra per cercarlo.\"}");
                    }
                }
                c.close();
                return;
            }
            if (path.startsWith("/data/") && method.equals("GET")) {
                String hp = target.bridgeHostPort();
                if (hp != null && proxy(c, in, headStr, hp, true)) { c.close(); return; }
            }
            if (!method.equals("GET") && !method.equals("HEAD")) { sendText(out, 405, "text/plain", "metodo non permesso"); c.close(); return; }
            serveFile(out, path, method.equals("HEAD"));
            c.close();
        } catch (IOException e) {
            try { c.close(); } catch (IOException ignored) { }
        }
    }

    private static byte[] readHead(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(1024);
        int last4 = 0, x;
        while ((x = in.read()) != -1) {
            b.write(x);
            last4 = (last4 << 8) | (x & 0xff);
            if (last4 == 0x0d0a0d0a) return b.toByteArray();
            if (b.size() > 65536) return null;
        }
        return null;
    }

    /** Ripete la richiesta al ponte e rimanda indietro la risposta cosi' com'e'. false = ponte non raggiunto (o, con fallback, risposta non 200). */
    private boolean proxy(Socket client, InputStream cin, String head, String hostPort, boolean onlyOk) {
        String[] hp = hostPort.split(":");
        Socket b = new Socket();
        boolean started = false;
        try {
            b.connect(new InetSocketAddress(hp[0], Integer.parseInt(hp[1])), 2500);
            b.setSoTimeout(onlyOk ? 8000 : 0);
            OutputStream bout = b.getOutputStream();
            bout.write(rewriteHead(head, hostPort).getBytes(StandardCharsets.ISO_8859_1));
            bout.flush();
            client.setSoTimeout(0);
            // corpo della richiesta (POST /api/comando, /accedi ...): dal tablet al ponte in parallelo
            Thread up = new Thread(() -> {
                byte[] buf = new byte[8192];
                try { int r; while ((r = cin.read(buf)) >= 0) { bout.write(buf, 0, r); bout.flush(); } } catch (IOException ignored) { }
            }, "navcom-su");
            up.setDaemon(true);
            up.start();
            InputStream bin = b.getInputStream();
            byte[] status = new byte[12];
            int n = 0;
            while (n < 12) { int r = bin.read(status, n, 12 - n); if (r < 0) break; n += r; }
            if (n < 12) { b.close(); return false; }
            if (onlyOk && !new String(status, StandardCharsets.ISO_8859_1).substring(9, 12).equals("200")) { b.close(); return false; }
            OutputStream cout = client.getOutputStream();
            started = true;
            cout.write(status, 0, n);
            byte[] buf = new byte[16384];
            int r;
            while ((r = bin.read(buf)) >= 0) { cout.write(buf, 0, r); cout.flush(); }
            b.close();
            return true;
        } catch (IOException e) {
            try { b.close(); } catch (IOException ignored) { }
            return started; // risposta gia' partita: il tablet vede una connessione chiusa e il flusso riprova da solo
        }
    }

    static String rewriteHead(String head, String hostPort) {
        StringBuilder sb = new StringBuilder();
        String[] lines = head.split("\r\n");
        sb.append(lines[0]).append("\r\n");
        for (int i = 1; i < lines.length; i++) {
            String l = lines[i];
            if (l.isEmpty()) continue;
            String k = l.contains(":") ? l.substring(0, l.indexOf(':')).trim().toLowerCase(Locale.ROOT) : "";
            if (k.equals("host") || k.equals("connection") || k.equals("keep-alive") || k.equals("proxy-connection")) continue;
            sb.append(l).append("\r\n");
        }
        sb.append("Host: ").append(hostPort).append("\r\n");
        sb.append("Connection: close\r\n\r\n");
        return sb.toString();
    }

    // ---------------------------------------------------------------- file dell'app

    private void serveFile(OutputStream out, String rawPath, boolean headOnly) throws IOException {
        String path;
        try { path = URLDecoder.decode(rawPath.replace("+", "%2B"), "UTF-8"); } catch (IllegalArgumentException e) { sendText(out, 400, "text/plain", "indirizzo non valido"); return; }
        if (path.contains("..") || path.contains("\\")) { sendText(out, 400, "text/plain", "indirizzo non valido"); return; }
        if (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty() || path.endsWith("/")) path = path + "index.html";
        byte[] body = read(path);
        if (body == null && !path.contains(".")) {
            if (read(path + "/index.html") != null) { redirect(out, "/" + path + "/"); return; }
        }
        if (body == null) { sendText(out, 404, "text/plain; charset=utf-8", "non trovato: " + path); return; }
        String type = mime(path);
        if (type.startsWith("text/html")) body = injectShim(new String(body, StandardCharsets.UTF_8)).getBytes(StandardCharsets.UTF_8);
        String h = "HTTP/1.1 200 OK\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
            + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
        out.write(h.getBytes(StandardCharsets.ISO_8859_1));
        if (!headOnly) out.write(body);
        out.flush();
    }

    private byte[] read(String path) {
        try (InputStream in = files.open(path)) {
            if (in == null) return null;
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int r;
            while ((r = in.read(buf)) >= 0) b.write(buf, 0, r);
            return b.toByteArray();
        } catch (IOException e) { return null; }
    }

    static String injectShim(String html) {
        int i = html.toLowerCase(Locale.ROOT).indexOf("<head");
        if (i < 0) return SHIM + html;
        int j = html.indexOf('>', i);
        return html.substring(0, j + 1) + SHIM + html.substring(j + 1);
    }

    static String mime(String p) {
        String e = p.contains(".") ? p.substring(p.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
        switch (e) {
            case "html": case "htm": return "text/html; charset=utf-8";
            case "js": case "mjs": return "text/javascript; charset=utf-8";
            case "css": return "text/css; charset=utf-8";
            case "json": case "webmanifest": return "application/json; charset=utf-8";
            case "csv": return "text/csv; charset=utf-8";
            case "txt": case "md": return "text/plain; charset=utf-8";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "ico": return "image/x-icon";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "wasm": return "application/wasm";
            case "xlsx": return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            case "ctm": case "bin": return "application/octet-stream";
            default: return "application/octet-stream";
        }
    }

    private static void redirect(OutputStream out, String to) throws IOException {
        out.write(("HTTP/1.1 301 Moved Permanently\r\nLocation: " + to + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    private static void sendText(OutputStream out, int code, String type, String text) throws IOException {
        byte[] b = text.getBytes(StandardCharsets.UTF_8);
        String reason = code == 200 ? "OK" : code == 404 ? "Not Found" : code == 503 ? "Service Unavailable" : code == 405 ? "Method Not Allowed" : "Bad Request";
        out.write(("HTTP/1.1 " + code + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + b.length
            + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.write(b);
        out.flush();
    }

    static final String PAGINA_SPENTO = "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
        + "<body style='background:#05090c;color:#cfe;font:18px system-ui;padding:24px'><h1 style='color:#35e6b4'>Ponte NAVCOM non trovato</h1>"
        + "<p>Il tablet non vede il PC. Accendi NAVCOM sul Titan dall'icona del desktop, stesso Wi-Fi di casa, poi tocca il pallino in alto a destra e <b>Cerca il PC</b>.</p>"
        + "<p><a href='/' style='color:#35e6b4'>Torna a NAVCOM</a> (funziona anche senza PC)</p></body>";
}
