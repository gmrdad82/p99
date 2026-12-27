package com.pitomd.p99;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

public final class P99Read extends BroadcastReceiver {
    static final String ACTION = "com.pitomd.p99.MARK_READ";
    static final String TAG = "tag";
    static final String KEY = "key";
    static final String TOKEN = "read";
    static final String ADDRESS = "read_url";
    private static final int TIMEOUT_MS = 8000;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && NotificationManager.ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED.equals(intent.getAction())
                && P99Push.CHANNEL.equals(intent.getStringExtra(NotificationManager.EXTRA_NOTIFICATION_CHANNEL_ID))) {
            P99Push.chosen(context);
            return;
        }
        if (intent == null || intent.getAction() == null || !intent.getAction().startsWith(ACTION))
            return;
        final String tag = intent.getStringExtra(TAG);
        final String key = intent.getStringExtra(KEY);
        final String token = intent.getStringExtra(TOKEN);
        final String url = intent.getStringExtra(ADDRESS);
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null && tag != null)
            P99Push.forget(context, manager, tag);
        final String device = P99Push.deviceToken(context);
        if (key == null || token == null || url == null || !url.startsWith("https://") || device == null)
            return;
        final PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                post(url, body(key, token, device));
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

    private static void post(String url, String body) {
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
            if (http.getResponseCode() != 200)
                Log.w("P99", "push: Mark as read answered " + http.getResponseCode());
        } catch (java.io.IOException | RuntimeException e) {
            Log.w("P99", "push: Mark as read did not reach the space");
        } finally {
            if (http != null)
                http.disconnect();
        }
    }
}
