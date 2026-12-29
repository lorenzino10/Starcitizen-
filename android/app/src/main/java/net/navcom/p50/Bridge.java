package net.navcom.p50;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Trova il ponte NAVCOM sul PC (porta 8765) nella rete di casa e controlla che risponda.
 * Prima l'ultimo indirizzo buono, poi tutta la sottorete del Wi-Fi (l'IP del Titan cambia).
 * Solo Java puro: niente Android qui dentro.
 */
public final class Bridge implements LocalServer.Target {
    public static final int BRIDGE_PORT = 8765;

    public interface Store { String get(); void put(String hostPort); }
    public interface Listener { void changed(Bridge b); }
    /** Cookie del ponte salvato nel browser dell'app (per sapere se il tablet e' gia' entrato con la parola). */
    public interface Cookies { String get(); }

    public enum Stato { CERCO, PC, ENTRA, OFFLINE }

    private final Store store;
    private final Cookies cookies;
    private volatile Listener listener;
    private volatile String hostPort;     // es. 192.168.1.26:8765
    private volatile boolean alive;
    private volatile boolean logged;
    private volatile boolean scanning;
    private volatile String note = "";
    private Thread loop;
    private volatile boolean running;
    private volatile boolean kick;

    public Bridge(Store store, Cookies cookies) {
        this.store = store;
        this.cookies = cookies;
        this.hostPort = store.get();
    }

    public void setListener(Listener l) { listener = l; }
    public String hostPort() { return hostPort; }
    public boolean alive() { return alive; }
    public boolean logged() { return logged; }
    public boolean scanning() { return scanning; }
    public String note() { return note; }

    public Stato stato() {
        if (alive) return logged ? Stato.PC : Stato.ENTRA;
        return scanning ? Stato.CERCO : Stato.OFFLINE;
    }

    @Override public String bridgeHostPort() { return alive ? hostPort : null; }

    /** Indirizzo scritto a mano: "192.168.1.26" oppure "192.168.1.26:8765". */
    public void setManual(String s) {
        s = s == null ? "" : s.trim().replaceFirst("^https?://", "").replaceAll("/.*$", "");
        if (s.isEmpty()) return;
        if (!s.contains(":")) s = s + ":" + BRIDGE_PORT;
        hostPort = s;
        store.put(s);
        searchNow();
    }

    public synchronized void start() {
        if (running) return;
        running = true;
        loop = new Thread(this::run, "navcom-ponte");
        loop.setDaemon(true);
        loop.start();
    }

    public synchronized void stop() { running = false; if (loop != null) loop.interrupt(); }

    public void searchNow() { kick = true; if (loop != null) loop.interrupt(); }

    private void run() {
        int miss = 0;
        boolean first = true;
        while (running) {
            boolean forced = kick;
            kick = false;
            int code = hostPort == null ? -1 : probe(hostPort, null, 1500);
            if (isBridge(code)) {
                miss = 0;
                set(true, probe(hostPort, cookies.get(), 1500) == 200, "");
            } else {
                miss++;
                // il PC e' sparito: alla prima mancata ricerco subito, poi ogni minuto circa
                if (first || forced || alive || miss % 4 == 1) {
                    boolean wasAlive = alive;
                    if (wasAlive) set(false, false, "");
                    scanning = true; fire();
                    String found = scan();
                    scanning = false;
                    if (found != null) {
                        hostPort = found;
                        store.put(found);
                        miss = 0;
                        set(true, probe(found, cookies.get(), 1500) == 200, "");
                    } else {
                        set(false, false, "PC non trovato sul Wi-Fi");
                    }
                } else if (alive) {
                    set(false, false, "");
                }
            }
            first = false;
            try { Thread.sleep(alive ? 10000 : 15000); } catch (InterruptedException e) { /* cerca subito */ }
        }
    }

    private void set(boolean a, boolean l, String n) {
        boolean ch = a != alive || l != logged || !n.equals(note);
        alive = a; logged = l; note = n;
        if (ch) fire();
    }

    private void fire() { Listener l = listener; if (l != null) try { l.changed(this); } catch (RuntimeException ignored) { } }

    /** Dopo che hai scritto la parola: ricontrolla subito. */
    public void recheck() { searchNow(); }

    static boolean isBridge(int code) { return code == 200 || code == 401 || code == 403; }

    /** GET /api/stato sul ponte: codice HTTP, -1 se non risponde o non e' il ponte NAVCOM. */
    static int probe(String hostPort, String cookie, int timeoutMs) {
        String[] hp = hostPort.split(":");
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(hp[0], Integer.parseInt(hp[1])), timeoutMs);
            s.setSoTimeout(timeoutMs + 1000);
            OutputStream o = s.getOutputStream();
            String req = "GET /api/stato HTTP/1.1\r\nHost: " + hostPort + "\r\nAccept: application/json\r\nConnection: close\r\n"
                + (cookie != null && !cookie.isEmpty() ? "Cookie: " + cookie + "\r\n" : "") + "\r\n";
            o.write(req.getBytes(StandardCharsets.ISO_8859_1));
            o.flush();
            InputStream in = s.getInputStream();
            byte[] buf = new byte[4096];
            int n = 0, r;
            while (n < buf.length && (r = in.read(buf, n, buf.length - n)) >= 0) n += r;
            String t = new String(buf, 0, n, StandardCharsets.UTF_8);
            if (!t.startsWith("HTTP/") || t.length() < 12) return -1;
            int code = Integer.parseInt(t.substring(9, 12));
            // il ponte risponde sempre in JSON su /api/: cosi' non scambio un altro server per il PC
            if (!t.toLowerCase().contains("application/json")) return -1;
            return code;
        } catch (IOException | RuntimeException e) {
            return -1;
        }
    }

    /** Prova tutta la /24 di ogni rete del tablet. */
    String scan() {
        List<String> cands = candidates();
        if (cands.isEmpty()) return null;
        ExecutorService ex = Executors.newFixedThreadPool(48);
        AtomicReference<String> hit = new AtomicReference<>();
        for (String ip : cands) {
            ex.execute(() -> {
                if (hit.get() != null) return;
                String hp = ip + ":" + BRIDGE_PORT;
                if (isBridge(probe(hp, null, 450))) hit.compareAndSet(null, hp);
            });
        }
        ex.shutdown();
        try { ex.awaitTermination(25, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        ex.shutdownNow();
        return hit.get();
    }

    static List<String> candidates() {
        Set<String> out = new LinkedHashSet<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress a = ia.getAddress();
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    byte[] b = a.getAddress();
                    String pre = (b[0] & 255) + "." + (b[1] & 255) + "." + (b[2] & 255) + ".";
                    int self = b[3] & 255;
                    for (int i = 1; i < 255; i++) if (i != self) out.add(pre + i);
                }
            }
        } catch (IOException | RuntimeException ignored) { }
        return new ArrayList<>(out);
    }
}
