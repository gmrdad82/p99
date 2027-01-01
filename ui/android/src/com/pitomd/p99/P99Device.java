package com.pitomd.p99;

import android.app.Activity;
import android.app.Application;
import android.content.ComponentCallbacks;
import android.content.Context;
import android.content.res.Configuration;
import android.database.ContentObserver;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.fonts.Font;
import android.graphics.text.PositionedGlyphs;
import android.graphics.text.TextRunShaper;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.LinkedHashSet;
import java.util.Set;

public final class P99Device {
    private P99Device() {}

    private static final int BARS = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    private static final int[] WEIGHTS = { 400, 500, 600, 700 };
    private static boolean watching = false;
    private static Boolean barsDark = null;
    private static Activity heeded = null;

    private static native void changed(boolean dark, float textScale, boolean still);
    private static native void back();

    private static void heed(Activity activity) {
        if (heeded == activity)
            return;
        heeded = activity;
        final OnBackInvokedCallback heed = () -> {
            final View all = activity.getWindow().getDecorView();
            final WindowInsets now = all.getRootWindowInsets();
            final WindowInsetsController bars = all.getWindowInsetsController();
            if (bars != null && now != null && now.isVisible(WindowInsets.Type.ime()))
                bars.hide(WindowInsets.Type.ime());
            else
                back();
        };
        activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT + 1, heed);
    }

    public static void leave(Context context) {
        if (context instanceof Activity)
            ((Activity) context).runOnUiThread(() -> ((Activity) context).moveTaskToBack(true));
    }

    private static Configuration now(Context context) {
        return context.getApplicationContext().getResources().getConfiguration();
    }

    private static boolean night(Configuration configuration) {
        return (configuration.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    public static boolean dark(Context context) {
        return night(now(context));
    }

    public static float textScale(Context context) {
        return now(context).fontScale;
    }

    public static boolean still(Context context) {
        return Settings.Global.getFloat(context.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
    }

    private static void tell(Context context, Configuration configuration) {
        changed(night(configuration), configuration.fontScale, still(context));
    }

    public static void watch(Context context) {
        final Application app = (Application) context.getApplicationContext();
        new Handler(Looper.getMainLooper()).post(() -> {
            if (!watching) {
                watching = true;
                app.registerComponentCallbacks(new ComponentCallbacks() {
                    @Override public void onConfigurationChanged(Configuration configuration) { tell(app, configuration); }
                    @Override public void onLowMemory() {}
                });
                app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                    @Override public void onActivityResumed(Activity activity) {
                        tell(app, now(app));
                        raise(activity);
                    }
                    @Override public void onActivityCreated(Activity activity, Bundle state) {}
                    @Override public void onActivityStarted(Activity activity) {}
                    @Override public void onActivityPaused(Activity activity) {}
                    @Override public void onActivityStopped(Activity activity) {}
                    @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) {}
                    @Override public void onActivityDestroyed(Activity activity) {}
                });
                app.getContentResolver().registerContentObserver(Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false,
                    new ContentObserver(new Handler(Looper.getMainLooper())) {
                        @Override public void onChange(boolean self, Uri uri) { tell(app, now(app)); }
                    });
            }
            tell(app, now(app));
            if (context instanceof Activity)
                heed((Activity) context);
        });
    }

    public static void bars(Context context, boolean dark) {
        if (!(context instanceof Activity))
            return;
        final Activity activity = (Activity) context;
        activity.runOnUiThread(() -> {
            barsDark = dark;
            raise(activity);
        });
    }

    private static void raise(Activity activity) {
        WindowInsetsController controller = activity.getWindow().getInsetsController();
        if (controller != null && barsDark != null)
            controller.setSystemBarsAppearance(barsDark ? 0 : BARS, BARS);
    }

    public static String fontFiles(Context context, boolean mono) {
        final Typeface base = mono ? Typeface.MONOSPACE : Typeface.DEFAULT;
        final Set<String> files = new LinkedHashSet<>();
        for (int italic = 0; italic < 2; ++italic) {
            for (int weight : WEIGHTS) {
                final Paint paint = new Paint();
                paint.setTypeface(Typeface.create(base, weight, italic == 1));
                paint.setTextSize(48);
                final PositionedGlyphs glyphs = TextRunShaper.shapeTextRun("Hag", 0, 3, 0, 3, 0, 0, false, paint);
                if (glyphs.glyphCount() == 0)
                    continue;
                final String file = file(context, glyphs.getFont(0));
                if (file != null)
                    files.add(file);
            }
        }
        return String.join("\n", files);
    }

    private static String file(Context context, Font font) {
        final File file = font.getFile();
        if (file != null && file.canRead())
            return file.getAbsolutePath();
        final ByteBuffer bytes = font.getBuffer().duplicate();
        bytes.rewind();
        final File kept = new File(context.getCacheDir(), "device-font-" + font.getSourceIdentifier() + "-" + bytes.remaining() + ".ttf");
        if (kept.length() == bytes.remaining())
            return kept.getAbsolutePath();
        try (FileOutputStream out = new FileOutputStream(kept)) {
            out.getChannel().write(bytes);
            return kept.getAbsolutePath();
        } catch (IOException e) {
            return null;
        }
    }
}
