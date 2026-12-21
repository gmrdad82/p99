package com.pitomd.p99;

import android.app.Activity;
import android.content.Context;
import android.os.Build;
import android.graphics.Insets;
import android.view.Display;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import java.util.Collections;
import java.util.Set;
import java.util.WeakHashMap;

public final class P99Guard {
    private P99Guard() {}

    private static native void keyboardMoved(int x, int y, int width, int height);

    public static void watchKeyboard(Context context) {
        if (!(context instanceof Activity))
            return;
        final Activity activity = (Activity) context;
        activity.runOnUiThread(() -> {
            final View decor = activity.getWindow().getDecorView();
            final int[] last = { -1, -1, -1 };
            decor.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
                WindowInsets insets = decor.getRootWindowInsets();
                if (insets == null)
                    return;
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                int width = decor.getWidth();
                int height = decor.getHeight();
                if (last[0] == ime.bottom && last[1] == width && last[2] == height)
                    return;
                last[0] = ime.bottom;
                last[1] = width;
                last[2] = height;
                keyboardMoved(0, height - ime.bottom, width, ime.bottom);
            });
        });
    }

    private static final float FASTEST = 120.5f;
    private static volatile float wanted = 0;
    private static final Set<SurfaceView> RAISED = Collections.newSetFromMap(new WeakHashMap<>());

    public static void fastestRefresh(Context context) {
        if (!(context instanceof Activity))
            return;
        final Activity activity = (Activity) context;
        activity.runOnUiThread(() -> {
            final View decor = activity.getWindow().getDecorView();
            wanted = pickMode(activity);
            raise(decor, false);
            decor.getViewTreeObserver().addOnGlobalLayoutListener(() -> {
                float now = pickMode(activity);
                boolean changed = now != wanted;
                wanted = now;
                raise(decor, changed);
            });
        });
    }

    private static float pickMode(Activity activity) {
        Display display = Build.VERSION.SDK_INT >= 30 ? activity.getDisplay() : activity.getWindowManager().getDefaultDisplay();
        if (display == null)
            return 0;
        Display.Mode now = display.getMode();
        Display.Mode best = now;
        for (Display.Mode mode : display.getSupportedModes()) {
            if (mode.getPhysicalWidth() != now.getPhysicalWidth() || mode.getPhysicalHeight() != now.getPhysicalHeight())
                continue;
            if (mode.getRefreshRate() <= FASTEST && (best.getRefreshRate() > FASTEST || mode.getRefreshRate() > best.getRefreshRate()))
                best = mode;
        }
        float rate = Math.min(best.getRefreshRate(), FASTEST);
        WindowManager.LayoutParams params = activity.getWindow().getAttributes();
        if (params.preferredDisplayModeId != best.getModeId() || params.preferredRefreshRate != rate) {
            params.preferredDisplayModeId = best.getModeId();
            params.preferredRefreshRate = rate;
            activity.getWindow().setAttributes(params);
        }
        return rate;
    }

    private static void raise(View view, boolean changed) {
        if (view instanceof SurfaceView) {
            SurfaceView surface = (SurfaceView) view;
            boolean fresh = RAISED.add(surface);
            if (fresh) {
                surface.getHolder().addCallback(new SurfaceHolder.Callback() {
                    @Override public void surfaceCreated(SurfaceHolder holder) { vote(holder); }
                    @Override public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) { vote(holder); }
                    @Override public void surfaceDestroyed(SurfaceHolder holder) {}
                });
                if (Build.VERSION.SDK_INT >= 35)
                    surface.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
            }
            if (fresh || changed)
                vote(surface.getHolder());
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); ++i)
                raise(group.getChildAt(i), changed);
        }
    }

    private static void vote(SurfaceHolder holder) {
        float rate = wanted;
        Surface surface = holder.getSurface();
        if (Build.VERSION.SDK_INT < 30 || rate <= 0 || surface == null || !surface.isValid())
            return;
        surface.setFrameRate(rate, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT);
    }

    public static void oneTimeCode(Context context) {
        if (!(context instanceof Activity) || Build.VERSION.SDK_INT < 26)
            return;
        final Activity activity = (Activity) context;
        activity.runOnUiThread(() -> {
            View view = activity.getWindow().getCurrentFocus();
            if (view == null)
                return;
            view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
            view.setAutofillHints("smsOTPCode");
        });
    }

    public static void secretShown(Context context, boolean shown) {
        if (!(context instanceof Activity) || Build.VERSION.SDK_INT < 33)
            return;
        final Activity activity = (Activity) context;
        activity.runOnUiThread(() -> activity.setRecentsScreenshotEnabled(!shown));
    }
}
