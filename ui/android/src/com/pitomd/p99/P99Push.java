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
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class P99Push {
    private P99Push() {}

    public static final String CHANNEL = "cards";
    private static final String[][] CHANNELS = {
        { "mentions", "Mentions and replies", "When someone mentions you or replies to your comment" },
        { "assigned", "Assigned to you", "When a card is assigned to you or filed for you" },
        { CHANNEL, "Card updates", "Comments, moves, marks, reactions and edits on your cards" },
        { "due", "Due", "When the due day of one of your cards is set or changed" },
    };
    private static final String SUMMARY = "p99-space:";
    private static final int SUMMARY_LINES = 5;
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
            channels(context);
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

    public static void show(Context context, Map<String, String> data) {
        final String link = data.get(LINK);
        final String title = data.get("title");
        if (title == null || link == null || !link.startsWith(CARD) || !granted(context))
            return;
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null)
            return;
        channels(context);
        final String channel = known(data.get("channel"));
        final String tag = filled(data.get("tag"), link);
        final String body = filled(data.get("body"), "");
        final String subtitle = data.get("subtitle");
        final String space = filled(data.get("group"), CHANNEL);
        final String group = "p99/" + space;
        final PendingIntent tap = opening(context, tag, link);
        final Notification.Builder notice = new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.p99_notice)
                .setColor(COLOUR)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(System.currentTimeMillis())
                .setCategory(categoryOf(data.get("kind")))
                .setGroup(group)
                .addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.p99_notice), "Open", tap).build());
        if (subtitle != null && !subtitle.isEmpty())
            notice.setSubText(subtitle);
        final Bitmap face = face(context, data.get("initials"), data.get("face"));
        if (face != null)
            notice.setLargeIcon(face);
        manager.notify(tag, 0, notice.build());
        summarize(context, manager, group, channel, tag, title, filled(data.get("space_name"), space));
    }

    private static void summarize(Context context, NotificationManager manager, String group, String channel, String tag, String title, String spaceName) {
        final List<String> lines = new ArrayList<>();
        lines.add(title);
        int count = 1;
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            final Notification n = shown.getNotification();
            if (!group.equals(n.getGroup()) || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || tag.equals(shown.getTag()))
                continue;
            count++;
            final CharSequence line = n.extras.getCharSequence(Notification.EXTRA_TITLE);
            if (line != null && lines.size() < SUMMARY_LINES)
                lines.add(line.toString());
        }
        final Notification.InboxStyle inbox = new Notification.InboxStyle().setSummaryText(spaceName);
        for (String line : lines)
            inbox.addLine(line);
        final Intent app = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        final Notification.Builder summary = new Notification.Builder(context, channel)
                .setSmallIcon(R.drawable.p99_notice)
                .setColor(COLOUR)
                .setContentTitle(spaceName)
                .setContentText(count == 1 ? "1 card changed" : count + " cards changed")
                .setSubText(spaceName)
                .setStyle(inbox)
                .setGroup(group)
                .setGroupSummary(true)
                .setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN)
                .setAutoCancel(true);
        if (app != null)
            summary.setContentIntent(PendingIntent.getActivity(context, (SUMMARY + group).hashCode(), app, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        manager.notify(SUMMARY + group, 0, summary.build());
    }

    private static PendingIntent opening(Context context, String tag, String link) {
        final Intent open = new Intent(OPEN).setPackage(context.getPackageName()).putExtra(LINK, link);
        return PendingIntent.getActivity(context, tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static String filled(String text, String otherwise) {
        return text == null || text.isEmpty() ? otherwise : text;
    }

    private static String known(String channel) {
        for (String[] c : CHANNELS)
            if (c[0].equals(channel))
                return channel;
        return CHANNEL;
    }

    private static String categoryOf(String kind) {
        if ("due".equals(kind))
            return Notification.CATEGORY_REMINDER;
        if ("assigned".equals(kind))
            return Notification.CATEGORY_EVENT;
        return Notification.CATEGORY_SOCIAL;
    }

    private static int blend(int colour, int toward, float amount) {
        final float keep = 1f - amount;
        return Color.rgb(
                Math.round(Color.red(colour) * keep + Color.red(toward) * amount),
                Math.round(Color.green(colour) * keep + Color.green(toward) * amount),
                Math.round(Color.blue(colour) * keep + Color.blue(toward) * amount));
    }

    private static Bitmap face(Context context, String initials, String colour) {
        if (initials == null || initials.isEmpty() || initials.length() > 4)
            return null;
        int fill = COLOUR;
        try {
            if (colour != null)
                fill = Color.parseColor(colour);
        } catch (IllegalArgumentException e) {
            fill = COLOUR;
        }
        final int size = Math.max(64, context.getResources().getDimensionPixelSize(android.R.dimen.notification_large_icon_width));
        final Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        final Canvas canvas = new Canvas(bitmap);
        final float r = size / 2f;
        final Paint disc = new Paint(Paint.ANTI_ALIAS_FLAG);
        disc.setShader(new RadialGradient(size * 0.4f, size * 0.35f, size * 0.75f,
                new int[] { blend(fill, Color.WHITE, 0.3f), fill, blend(fill, Color.BLACK, 0.3f) },
                new float[] { 0f, 0.55f, 1f }, Shader.TileMode.CLAMP));
        canvas.drawCircle(r, r, r, disc);
        final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        text.setColor(Color.WHITE);
        text.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        text.setTextAlign(Paint.Align.CENTER);
        text.setTextSize(size * (initials.length() > 1 ? 0.4f : 0.5f));
        text.setShadowLayer(size * 0.03f, 0f, size * 0.015f, 0x73000000);
        final Rect bounds = new Rect();
        text.getTextBounds(initials, 0, initials.length(), bounds);
        canvas.drawText(initials, r, r - bounds.exactCenterY(), text);
        return bitmap;
    }

    private static boolean granted(Context context) {
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static void channels(Context context) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null)
            return;
        final List<NotificationChannel> made = new ArrayList<>();
        for (String[] c : CHANNELS) {
            final NotificationChannel channel = new NotificationChannel(c[0], c[1], NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription(c[2]);
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            channel.enableLights(true);
            channel.setLightColor(COLOUR);
            made.add(channel);
        }
        manager.createNotificationChannels(made);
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
