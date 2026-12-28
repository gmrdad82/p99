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
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StyleSpan;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class P99Push {
    private P99Push() {}

    public static final String CHANNEL = "waits";
    private static final String UNCOUNTED = "cards";
    private static final String[] BEFORE = { "mentions", "assigned", "updates", "due" };
    private static final String OFF = "off";
    private static final String TOLD = "told:";
    private static final long TOLD_MS = 28L * 24 * 60 * 60 * 1000;
    private static final String SUMMARY = "p99-space:";
    private static final int SUMMARY_LINES = 5;
    public static final String OPEN = "com.pitomd.p99.OPEN_CARD";
    public static final String LINK = "link";
    private static final String CARD = "p99://card/";
    private static final int ASKED = 9901;
    private static final int COLOUR = 0xFF114AFF;
    private static final String PREFS = "p99_push";
    private static final String TOKEN = "token";
    private static final String BADGE = "badge:";
    private static final String CLAUDE = "\u273B";
    private static final String CODEX = "\u2B21";
    private static final String FACES = "p99-faces";
    private static final int FACE_MS = 4000;
    private static final int FACE_BYTES = 512 * 1024;
    private static final String PICTURE = "https://";
    private static final String PROOF = "[A-Za-z0-9_-]{43}";

    private static native void tokenArrived(String token, String name);
    private static native void linkOpened(String link);
    private static native void challengeArrived(String challenge);

    private static boolean attached;
    private static boolean asked;
    private static boolean fetched;
    private static boolean watching;
    private static String heldToken;
    private static String heldLink;
    private static String heardToken;
    private static String heldChallenge;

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
        if (heldChallenge != null) {
            final String challenge = heldChallenge;
            heldChallenge = null;
            challengeArrived(challenge);
        }
    }

    public static synchronized void prove(String challenge) {
        if (challenge == null || !challenge.matches(PROOF))
            return;
        if (attached)
            challengeArrived(challenge);
        else
            heldChallenge = challenge;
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
        heardToken = token;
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
        final String tag = filled(data.get("tag"), link);
        if (off(context, data.get("channel")) || !newer(context, tag, data.get("at"), true))
            return;
        final String body = filled(data.get("body"), "");
        final String subtitle = data.get("subtitle");
        final String space = filled(data.get("group"), UNCOUNTED);
        final String group = "p99/" + space;
        final String kind = filled(data.get("kind"), "update");
        final String who = data.get("who");
        final long when = System.currentTimeMillis();
        final PendingIntent tap = opening(context, tag, link);
        Bitmap face = picture(context, data.get("picture"), data.get("person"), data.get("picture_v"));
        final boolean named = who != null && !who.isEmpty();
        final boolean pictured = named && face != null;
        if (face == null)
            face = face(context, data.get("initials"), data.get("face"));
        face = marked(context, face, data.get("agent"));
        final Notification.Builder notice = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.p99_notice)
                .setColor(COLOUR)
                .setContentTitle(title)
                .setContentText(pictured ? happened(who, body) : told(who, body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setWhen(when)
                .setBadgeIconType(Notification.BADGE_ICON_SMALL)
                .setCategory(categoryOf(kind))
                .setGroup(group)
                .setAllowSystemGeneratedContextualActions(false)
                .addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.p99_notice), "Open", tap).build());
        final PendingIntent read = reading(context, tag, data);
        if (read != null)
            notice.addAction(new Notification.Action.Builder(Icon.createWithResource(context, R.drawable.p99_notice), "Mark as read", read)
                    .setSemanticAction(Notification.Action.SEMANTIC_ACTION_MARK_AS_READ)
                    .build());
        final Notification.BigTextStyle whole = new Notification.BigTextStyle();
        if (named && !pictured)
            whole.setBigContentTitle(signed(who));
        whole.bigText((pictured ? happened(who, body) : named ? title + "\n" + spoken(who, body) : body) + (subtitle == null || subtitle.isEmpty() ? "" : "\n" + subtitle));
        notice.setStyle(whole);
        if (face != null)
            notice.setLargeIcon(face);
        manager.notify(tag, 0, notice.build());
        summarize(context, manager, group, tag, title, filled(data.get("space_name"), space), tap);
    }

    public static void clear(Context context, Map<String, String> data) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        final String tag = data.get("tag");
        if (manager == null || tag == null || !newer(context, tag, data.get("at"), false))
            return;
        forget(context, manager, tag);
    }

    public static void seen(Context context, String space, String key) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || key == null || key.isEmpty())
            return;
        if (space != null && !space.isEmpty())
            forget(context, manager, space + "/" + key);
        forget(context, manager, key);
    }

    static void forget(Context context, NotificationManager manager, String tag) {
        String group = null;
        for (StatusBarNotification shown : manager.getActiveNotifications())
            if (tag.equals(shown.getTag()))
                group = shown.getNotification().getGroup();
        manager.cancel(tag, 0);
        if (group == null)
            return;
        for (StatusBarNotification shown : manager.getActiveNotifications()) {
            final Notification n = shown.getNotification();
            if (group.equals(n.getGroup()) && (n.flags & Notification.FLAG_GROUP_SUMMARY) == 0 && !tag.equals(shown.getTag()))
                return;
        }
        manager.cancel(SUMMARY + group, 0);
    }

    static synchronized boolean newer(Context context, String tag, String said, boolean shows) {
        if (said == null || !said.matches("[0-9]{1,15}"))
            return true;
        final SharedPreferences store = prefs(context);
        final long at = Long.parseLong(said);
        final long last = store.getLong(TOLD + tag, 0);
        if (shows ? at <= last : at < last)
            return false;
        final SharedPreferences.Editor edit = store.edit().putLong(TOLD + tag, at);
        for (Map.Entry<String, ?> entry : store.getAll().entrySet())
            if (entry.getKey().startsWith(TOLD) && entry.getValue() instanceof Long && (Long) entry.getValue() < at - TOLD_MS)
                edit.remove(entry.getKey());
        edit.commit();
        return true;
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String deviceToken(Context context) {
        final String held = heardToken;
        return held != null ? held : prefs(context).getString(TOKEN, null);
    }

    static void keepToken(Context context, String token) {
        if (token != null && !token.isEmpty())
            prefs(context).edit().putString(TOKEN, token).apply();
    }

    static String signed(String who) {
        return who.endsWith(" " + CLAUDE) ? who + " Claude" : who;
    }

    static int named(String who) {
        for (final String sign : new String[] { CLAUDE, CODEX }) {
            final int at = who.lastIndexOf(" " + sign);
            if (at > 0)
                return at;
        }
        return who.length();
    }

    private static CharSequence told(String who, String body) {
        if (who == null || who.isEmpty() || !body.startsWith(who + " "))
            return body;
        final SpannableStringBuilder said = new SpannableStringBuilder(signed(who)).append(body, who.length(), body.length());
        said.setSpan(new StyleSpan(Typeface.BOLD), 0, named(who), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return said;
    }

    static String happened(String who, String body) {
        return spoken(who, body).replaceFirst("^(Moved|Assigned|Set) it ", "$1 ");
    }

    static String spoken(String who, String body) {
        final String rest = body.startsWith(who + " ") ? body.substring(who.length() + 1) : body;
        if (rest.isEmpty())
            return body;
        final int first = rest.offsetByCodePoints(0, 1);
        return rest.substring(0, first).toUpperCase(Locale.ROOT) + rest.substring(first);
    }

    private static PendingIntent reading(Context context, String tag, Map<String, String> data) {
        final String token = data.get("read");
        final String url = data.get("read_url");
        final String key = data.get("key");
        if (token == null || url == null || key == null || !url.startsWith(PICTURE))
            return null;
        final Intent intent = new Intent(context, P99Read.class)
                .setAction(P99Read.ACTION + "/" + tag)
                .putExtra(P99Read.TAG, tag)
                .putExtra(P99Read.KEY, key)
                .putExtra(P99Read.TOKEN, token)
                .putExtra(P99Read.ADDRESS, url);
        return PendingIntent.getBroadcast(context, tag.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static Bitmap picture(Context context, String url, String person, String version) {
        if (url == null || !url.startsWith(PICTURE) || person == null || version == null || !version.matches("[0-9a-f]{16}"))
            return null;
        final String who = person.replaceAll("[^A-Za-z0-9._-]", "_");
        final File dir = new File(context.getCacheDir(), FACES);
        final File kept = new File(dir, who + "-" + version + ".png");
        if (kept.isFile()) {
            final Bitmap held = BitmapFactory.decodeFile(kept.getPath());
            if (held != null)
                return held;
        }
        final byte[] bytes = fetch(url);
        if (bytes == null)
            return null;
        final Bitmap round = round(context, decoded(context, bytes));
        if (round == null)
            return null;
        if (dir.isDirectory() || dir.mkdirs()) {
            final File[] old = dir.listFiles((d, name) -> name.startsWith(who + "-") && !name.equals(kept.getName()));
            if (old != null)
                for (File f : old)
                    f.delete();
            try (FileOutputStream out = new FileOutputStream(kept)) {
                round.compress(Bitmap.CompressFormat.PNG, 100, out);
            } catch (java.io.IOException e) {
                kept.delete();
            }
        }
        return round;
    }

    private static byte[] fetch(String url) {
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(url).openConnection();
            http.setConnectTimeout(FACE_MS);
            http.setReadTimeout(FACE_MS);
            http.setInstanceFollowRedirects(false);
            if (http.getResponseCode() != 200)
                return null;
            try (InputStream in = http.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                final byte[] chunk = new byte[16 * 1024];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    out.write(chunk, 0, n);
                    if (out.size() > FACE_BYTES)
                        return null;
                }
                return out.toByteArray();
            }
        } catch (java.io.IOException | RuntimeException e) {
            Log.w("P99", "push: the picture did not come");
            return null;
        } finally {
            if (http != null)
                http.disconnect();
        }
    }

    private static Bitmap decoded(Context context, byte[] bytes) {
        final BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0)
            return null;
        final int want = iconSize(context);
        int sample = 1;
        while (Math.min(bounds.outWidth, bounds.outHeight) / (sample * 2) >= want)
            sample *= 2;
        final BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
    }

    static Bitmap round(Context context, Bitmap source) {
        if (source == null)
            return null;
        final int size = iconSize(context);
        final Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        final float side = Math.min(source.getWidth(), source.getHeight());
        final Matrix fit = new Matrix();
        fit.setScale(size / side, size / side);
        fit.preTranslate(-(source.getWidth() - side) / 2f, -(source.getHeight() - side) / 2f);
        final BitmapShader shader = new BitmapShader(source, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        shader.setLocalMatrix(fit);
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setShader(shader);
        new Canvas(out).drawCircle(size / 2f, size / 2f, size / 2f, paint);
        return out;
    }

    private static int iconSize(Context context) {
        return Math.max(64, context.getResources().getDimensionPixelSize(android.R.dimen.notification_large_icon_width));
    }

    private static void summarize(Context context, NotificationManager manager, String group, String tag, String title, String spaceName, PendingIntent card) {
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
        final Notification.Builder summary = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.p99_notice)
                .setColor(COLOUR)
                .setContentTitle(spaceName)
                .setContentText(count == 1 ? "1 card waits for you" : count + " cards wait for you")
                .setSubText(spaceName)
                .setStyle(inbox)
                .setGroup(group)
                .setGroupSummary(true)
                .setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN)
                .setBadgeIconType(Notification.BADGE_ICON_NONE)
                .setAutoCancel(true);
        if (count == 1)
            summary.setContentIntent(card);
        else if (app != null)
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
        final int size = iconSize(context);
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

    private static Bitmap marked(Context context, Bitmap face, String agent) {
        final int id = "claude".equals(agent) ? R.drawable.p99_agent_claude : "openai".equals(agent) ? R.drawable.p99_agent_openai : 0;
        final Bitmap mark = face == null || id == 0 ? null : BitmapFactory.decodeResource(context.getResources(), id);
        if (mark == null)
            return face;
        final float side = face.getWidth();
        final float disc = side * 0.44f;
        final float middle = side / 2f + (side - disc) / 2f * (float) Math.sqrt(0.5);
        final float half = disc * 0.33f;
        final Bitmap out = face.copy(Bitmap.Config.ARGB_8888, true);
        final Canvas canvas = new Canvas(out);
        final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(middle, middle, disc / 2f, paint);
        canvas.drawBitmap(mark, null, new RectF(middle - half, middle - half, middle + half, middle + half), paint);
        return out;
    }

    private static boolean granted(Context context) {
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private static synchronized void channels(Context context) {
        final NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null)
            return;
        final SharedPreferences.Editor edit = prefs(context).edit();
        for (String key : prefs(context).getAll().keySet())
            if (key.startsWith(BADGE))
                edit.remove(key);
        final Set<String> off = new HashSet<>();
        NotificationChannel before = null;
        boolean any = false;
        for (String id : BEFORE) {
            final NotificationChannel old = manager.getNotificationChannel(id);
            if (old == null)
                continue;
            any = true;
            if (old.getImportance() == NotificationManager.IMPORTANCE_NONE)
                off.add(id);
            else if (before == null)
                before = old;
        }
        final boolean none = any && before == null;
        final NotificationChannel channel = new NotificationChannel(CHANNEL, "Waiting on you",
                none ? NotificationManager.IMPORTANCE_NONE : before == null ? NotificationManager.IMPORTANCE_HIGH : before.getImportance());
        channel.setDescription("When a card starts to wait for you: a question, a mention, a reply, a card to check or a due day");
        channel.setSound(before == null ? null : before.getSound(), before == null ? null : before.getAudioAttributes());
        if (before != null)
            channel.setVibrationPattern(before.getVibrationPattern());
        channel.enableVibration(before != null && before.shouldVibrate());
        channel.setShowBadge(true);
        channel.enableLights(before == null || before.shouldShowLights());
        channel.setLightColor(COLOUR);
        manager.createNotificationChannel(channel);
        if (none || off.isEmpty())
            edit.remove(OFF);
        else
            edit.putStringSet(OFF, off);
        edit.commit();
        for (String id : BEFORE)
            manager.deleteNotificationChannel(id);
        manager.deleteNotificationChannel(UNCOUNTED);
    }

    static void chosen(Context context) {
        prefs(context).edit().remove(OFF).apply();
    }

    private static boolean off(Context context, String kind) {
        return prefs(context).getStringSet(OFF, new HashSet<>()).contains(UNCOUNTED.equals(kind) ? "updates" : filled(kind, ""));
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
