package com.storynyingi.redmate;

import android.content.Context;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.core.content.FileProvider;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Phones on one Wi-Fi or hotspot: each advertises a DNS-SD service, lists the others, and two of
 * them talk over a plain socket, one line of text per message. No server and no internet.
 */
@CapacitorPlugin(name = "Nearby")
public class NearbyPlugin extends Plugin {
    private static final String TYPE = "_wtchess._tcp.";
    private static final int MAX_LINE = 4096;

    private final String myId = UUID.randomUUID().toString().substring(0, 6);
    private final ExecutorService io = Executors.newCachedThreadPool();
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private final Map<String, NsdServiceInfo> players = new HashMap<>();
    private final ArrayDeque<NsdServiceInfo> toResolve = new ArrayDeque<>();
    private boolean resolving;

    private NsdManager nsd;
    private ServerSocket server;
    private NsdManager.RegistrationListener registration;
    private NsdManager.DiscoveryListener discovery;
    private Socket peer;
    private Socket pending;
    private BufferedReader pendingIn;
    private CountDownLatch listening;

    @PluginMethod
    public synchronized void start(PluginCall call) {
        stopLooking();
        try {
            nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
            server = new ServerSocket(0);
            final ServerSocket listening = server;
            io.execute(() -> acceptLoop(listening));

            NsdServiceInfo me = new NsdServiceInfo();
            // The id keeps two players with the same name apart and lets us ignore ourselves.
            String name = call.getString("name", "Player").replace("#", "");
            if (name.length() > 20) name = name.substring(0, 20);
            me.setServiceName(name + "#" + myId);
            me.setServiceType(TYPE);
            me.setPort(server.getLocalPort());
            registration = new NsdManager.RegistrationListener() {
                @Override public void onRegistrationFailed(NsdServiceInfo i, int e) { fail("Could not announce this phone (" + e + ")"); }
                @Override public void onUnregistrationFailed(NsdServiceInfo i, int e) { }
                @Override public void onServiceRegistered(NsdServiceInfo i) { }
                @Override public void onServiceUnregistered(NsdServiceInfo i) { }
            };
            nsd.registerService(me, NsdManager.PROTOCOL_DNS_SD, registration);

            discovery = new NsdManager.DiscoveryListener() {
                @Override public void onStartDiscoveryFailed(String t, int e) { fail("Could not look for players (" + e + ")"); }
                @Override public void onStopDiscoveryFailed(String t, int e) { }
                @Override public void onDiscoveryStarted(String t) { }
                @Override public void onDiscoveryStopped(String t) { }
                @Override public void onServiceFound(NsdServiceInfo i) {
                    if (!i.getServiceName().contains("#" + myId)) queueResolve(i);
                }
                @Override public void onServiceLost(NsdServiceInfo i) {
                    String id = i.getServiceName();
                    synchronized (NearbyPlugin.this) { players.remove(id); }
                    notifyListeners("lost", player(id));
                }
            };
            nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, discovery);
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(e.getMessage());
        }
    }

    private static JSObject player(String id) {
        int cut = id.lastIndexOf('#');
        JSObject o = new JSObject();
        o.put("id", id);
        o.put("name", cut > 0 ? id.substring(0, cut) : id);
        return o;
    }

    private void fail(String reason) {
        JSObject o = new JSObject();
        o.put("reason", reason);
        notifyListeners("failed", o);
    }

    /* Android resolves one service at a time, so take turns. */
    private synchronized void queueResolve(NsdServiceInfo i) {
        toResolve.add(i);
        resolveNext();
    }

    private synchronized void resolveNext() {
        if (resolving || toResolve.isEmpty() || nsd == null) return;
        resolving = true;
        nsd.resolveService(toResolve.poll(), new NsdManager.ResolveListener() {
            @Override public void onResolveFailed(NsdServiceInfo i, int e) { done(); }
            @Override public void onServiceResolved(NsdServiceInfo i) {
                String id = i.getServiceName();
                synchronized (NearbyPlugin.this) { players.put(id, i); }
                notifyListeners("found", player(id));
                done();
            }
            private void done() {
                synchronized (NearbyPlugin.this) { resolving = false; }
                resolveNext();
            }
        });
    }

    @PluginMethod
    public void connect(PluginCall call) {
        final NsdServiceInfo to;
        synchronized (this) {
            to = players.get(call.getString("id", ""));
        }
        if (to == null) { call.reject("That player has gone"); return; }
        io.execute(() -> {
            Socket s = new Socket();
            try {
                s.connect(new InetSocketAddress(to.getHost(), to.getPort()), 5000);
                BufferedReader in = reader(s);
                writeLine(s, "hello " + myId);
                s.setSoTimeout(30000); // they have this long to tap Accept
                String reply = readLine(in);
                if (!"accept".equals(reply)) { s.close(); call.reject("They said not now"); return; }
                s.setSoTimeout(0);
                call.resolve();
                talk(s, in, true);
            } catch (IOException e) {
                try { s.close(); } catch (IOException ignored) { }
                call.reject("Could not reach them");
            }
        });
    }

    private void acceptLoop(ServerSocket listening) {
        while (!listening.isClosed()) {
            try {
                Socket s = listening.accept();
                s.setSoTimeout(5000);
                BufferedReader in = reader(s);
                String hello = readLine(in);
                synchronized (this) {
                    if (hello == null || !hello.startsWith("hello ") || pending != null) { s.close(); continue; }
                    pending = s;
                    pendingIn = in;
                }
                String from = "Someone nearby";
                synchronized (this) {
                    String id = hello.substring(6).trim();
                    for (String key : players.keySet()) if (key.contains("#" + id)) from = key.substring(0, key.lastIndexOf('#'));
                }
                JSObject o = new JSObject();
                o.put("name", from);
                notifyListeners("request", o);
            } catch (IOException e) {
                if (listening.isClosed()) return;
            }
        }
    }

    @PluginMethod
    public void answer(PluginCall call) {
        final Socket s;
        final BufferedReader in;
        synchronized (this) { s = pending; in = pendingIn; pending = null; pendingIn = null; }
        if (s == null) { call.resolve(); return; }
        final boolean yes = call.getBoolean("accept", false);
        io.execute(() -> {
            try {
                writeLine(s, yes ? "accept" : "reject");
                if (!yes) { s.close(); return; }
                s.setSoTimeout(0);
                talk(s, in, false);
            } catch (IOException e) {
                fail("They left before the game started");
            } finally {
                call.resolve();
            }
        });
    }

    /* Announce the connection, then pass on lines until it drops. */
    private void talk(Socket s, BufferedReader in, boolean host) {
        closePeer();
        synchronized (this) { peer = s; }
        JSObject c = new JSObject();
        c.put("host", host);
        notifyListeners("connected", c);
        final CountDownLatch ready = new CountDownLatch(1);
        synchronized (this) { listening = ready; }
        io.execute(() -> {
            try {
                ready.await(5, TimeUnit.SECONDS);
                String line;
                while ((line = readLine(in)) != null) {
                    JSObject m = new JSObject();
                    m.put("text", line);
                    notifyListeners("message", m);
                }
            } catch (IOException | InterruptedException ignored) {
                // falls through to "closed"
            }
            boolean current;
            synchronized (this) { current = peer == s; if (current) peer = null; }
            if (current) notifyListeners("closed", new JSObject());
        });
    }

    /* JavaScript has its message listener in place: start delivering. */
    @PluginMethod
    public synchronized void listen(PluginCall call) {
        if (listening != null) listening.countDown();
        call.resolve();
    }

    @PluginMethod
    public void send(PluginCall call) {
        final Socket s;
        synchronized (this) { s = peer; }
        final String text = call.getString("text", "");
        if (s != null) writer.execute(() -> {
            try { writeLine(s, text); } catch (IOException ignored) { }
        });
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopLooking();
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        closePeer();
        call.resolve();
    }

    private synchronized void stopLooking() {
        if (nsd != null) {
            try { if (discovery != null) nsd.stopServiceDiscovery(discovery); } catch (IllegalArgumentException ignored) { }
            try { if (registration != null) nsd.unregisterService(registration); } catch (IllegalArgumentException ignored) { }
        }
        discovery = null;
        registration = null;
        players.clear();
        toResolve.clear();
        try { if (server != null) server.close(); } catch (IOException ignored) { }
        server = null;
        try { if (pending != null) pending.close(); } catch (IOException ignored) { }
        pending = null;
        pendingIn = null;
    }

    private synchronized void closePeer() {
        try { if (peer != null) peer.close(); } catch (IOException ignored) { }
        peer = null;
    }

    /* The system share sheet: the web view has no navigator.share of its own. */
    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
        getActivity().startActivity(Intent.createChooser(send, null));
        call.resolve();
    }

    /* A recorded finish, handed to whatever the player picks from the share sheet. */
    @PluginMethod
    public void shareClip(PluginCall call) {
        String name = new File(call.getString("name", "finish.mp4")).getName();
        try {
            File dir = new File(getContext().getCacheDir(), "clips");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no room for the clip");
            File clip = new File(dir, name);
            try (OutputStream out = new FileOutputStream(clip)) {
                out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", clip);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(call.getString("mime", "video/mp4"));
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            send.setClipData(ClipData.newRawUri(name, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(send, null));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("could not share the clip", e);
        }
    }

    @Override
    protected void handleOnDestroy() {
        stopLooking();
        closePeer();
    }

    private static BufferedReader reader(Socket s) throws IOException {
        return new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
    }

    /* Like readLine, but a stranger on the network cannot make us buffer without end. */
    private static String readLine(BufferedReader in) throws IOException {
        StringBuilder b = new StringBuilder();
        int ch;
        while ((ch = in.read()) != -1) {
            if (ch == '\n') return b.toString();
            if (b.length() >= MAX_LINE) throw new IOException("line too long");
            b.append((char) ch);
        }
        return null;
    }

    private static void writeLine(Socket s, String text) throws IOException {
        OutputStream out = s.getOutputStream();
        out.write((text + "\n").getBytes(StandardCharsets.UTF_8));
        out.flush();
    }
}
