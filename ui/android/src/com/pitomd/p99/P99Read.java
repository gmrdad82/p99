package com.pitomd.p99;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

public final class P99Read extends BroadcastReceiver {
    static final String ACTION = "com.pitomd.p99.MARK_READ";
    static final String TAG = "tag";
    static final String KEY = "key";
    static final String TOKEN = "read";
    static final String ADDRESS = "read_url";
    static final String SPACE = "space";
    private static final int TIMEOUT_MS = 8000;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null || !intent.getAction().startsWith(ACTION))
            return;
        final String tag = intent.getStringExtra(TAG);
        final String key = intent.getStringExtra(KEY);
        final String token = intent.getStringExtra(TOKEN);
        final String url = intent.getStringExtra(ADDRESS);
        final String space = intent.getStringExtra(SPACE);
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null && tag != null)
            P99Push.forget(context, manager, tag);
        final String device = P99Push.deviceToken(context);
        if (key == null || token == null || url == null || !url.startsWith("https://") || device == null)
            return;
        final Context app = context.getApplicationContext();
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                final String badge = post(url, body(key, token, device));
                if (badge != null && space != null) {
                    final Map<String, String> data = new HashMap<>();
                    data.put("space", space);
                    data.put("badge", badge);
                    P99Push.clear(app, data);
                }
            } finally {
                pending.finish();
            }
        }, "p99-read").start();
    }

    static String body(String key, String token, String device) {
        try {
            return new JSONObject().put("key", key).put("token", token).put("device", device).toString();
        } catch (JSONException e) {
            return "{}";
        }
    }

    private static String post(String url, String body) {
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(url).openConnection();
            http.setConnectTimeout(TIMEOUT_MS);
            http.setReadTimeout(TIMEOUT_MS);
            http.setInstanceFollowRedirects(false);
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setRequestProperty("content-type", "application/json");
            final byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            http.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream out = http.getOutputStream()) {
                out.write(bytes);
            }
            if (http.getResponseCode() != 200) {
                Log.w("P99", "push: Mark as read answered " + http.getResponseCode());
                return null;
            }
            try (InputStream in = http.getInputStream(); ByteArrayOutputStream got = new ByteArrayOutputStream()) {
                final byte[] chunk = new byte[4096];
                int n;
                while ((n = in.read(chunk)) > 0 && got.size() < 16 * 1024)
                    got.write(chunk, 0, n);
                return String.valueOf(new JSONObject(got.toString("UTF-8")).optInt("badge", 0));
            }
        } catch (java.io.IOException | JSONException | RuntimeException e) {
            Log.w("P99", "push: Mark as read did not reach the space");
            return null;
        } finally {
            if (http != null)
                http.disconnect();
        }
    }
}
