package com.pitomd.p99;

import android.Manifest;
import android.app.Activity;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;

public final class P99Push {
    private P99Push() {}

    public static final String CHANNEL = "cards";
    public static final String OPEN = "com.pitomd.p99.OPEN_CARD";
    public static final String LINK = "link";
    private static final String CARD = "p99://card/";
    private static final int ASKED = 9901;
    private static final int COLOUR = 0xFF114AFF;

    private static native void tokenArrived(String token, String name);
    private static native void linkOpened(String link);

    private static boolean attached;
    private static boolean asked;
    private static boolean fetched;
    private static boolean watching;
    private static String heldToken;
    private static String heldLink;

    public static synchronized void attach(Context context) {
        attached = true;
        if (P99Token.AVAILABLE)
            channel(context);
        if (context instanceof Activity) {
            take(((Activity) context).getIntent());
            watch((Activity) context);
        }
        if (heldLink != null) {
            final String link = heldLink;
            heldLink = null;
            linkOpened(link);
        }
        if (heldToken != null) {
            final String token = heldToken;
            heldToken = null;
            tokenArrived(token, Build.MODEL);
        }
    }

    public static synchronized void ask(Context context) {
        if (!P99Token.AVAILABLE)
            return;
        asked = true;
        if (granted(context)) {
            fetched = true;
            P99Token.fetch(context);
            return;
        }
        if (context instanceof Activity) {
            final Activity activity = (Activity) context;
            activity.runOnUiThread(() -> activity.requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, ASKED));
        }
    }

    public static synchronized void heard(String token) {
        if (token == null || token.isEmpty())
            return;
        if (attached)
            tokenArrived(token, Build.MODEL);
        else
            heldToken = token;
    }

    public static synchronized void open(String link) {
        if (link == null || !link.startsWith(CARD))
            return;
        if (attached)
            linkOpened(link);
        else
            heldLink = link;
    }

    public static void show(Context context, String title, String body, String link, String tag) {
        if (title == null || link == null || !link.startsWith(CARD) || !granted(context))
            return;
        channel(context);
        final String id = tag == null || tag.isEmpty() ? link : tag;
        final Intent open = new Intent(OPEN).setPackage(context.getPackageName()).putExtra(LINK, link);
        final PendingIntent tap = PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        final Notification notice = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.p99_notice)
                .setColor(COLOUR)
                .setContentTitle(title)
                .setContentText(body == null ? "" : body)
                .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_SOCIAL)
                .build();
        context.getSystemService(NotificationManager.class).notify(id, 0, notice);
    }

    private static boolean granted(Context context) {
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static void channel(Context context) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null)
            return;
        final NotificationChannel channel = new NotificationChannel(CHANNEL, "Cards", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Mentions, replies, reactions and changes to your cards");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private static void take(Intent intent) {
        if (intent == null)
            return;
        final String link = intent.getStringExtra(LINK);
        if (link == null)
            return;
        intent.removeExtra(LINK);
        open(link);
    }

    private static void watch(Activity activity) {
        if (watching)
            return;
        watching = true;
        activity.getApplication().registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
            @Override public void onActivityCreated(Activity a, Bundle state) {}
            @Override public void onActivityStarted(Activity a) {}
            @Override public void onActivityResumed(Activity a) { resumed(a); }
            @Override public void onActivityPaused(Activity a) {}
            @Override public void onActivityStopped(Activity a) {}
            @Override public void onActivitySaveInstanceState(Activity a, Bundle state) {}
            @Override public void onActivityDestroyed(Activity a) {}
        });
    }

    private static synchronized void resumed(Activity activity) {
        take(activity.getIntent());
        if (asked && !fetched && P99Token.AVAILABLE && granted(activity)) {
            fetched = true;
            P99Token.fetch(activity);
        }
    }
}
