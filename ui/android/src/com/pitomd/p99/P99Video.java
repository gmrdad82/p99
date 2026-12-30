package com.pitomd.p99;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.MediaController;
import android.widget.VideoView;

public final class P99Video {
    private P99Video() {}

    private static Dialog screen = null;

    private static native void refused();

    public static void play(Activity activity, String file) {
        activity.runOnUiThread(() -> show(activity, file));
    }

    private static void show(Activity activity, String file) {
        if (screen != null || activity.isFinishing())
            return;
        final Dialog dialog = new Dialog(activity, android.R.style.Theme_Material_NoActionBar_Fullscreen);
        final VideoView film = new VideoView(dialog.getContext());
        final MediaController controls = new MediaController(dialog.getContext());
        final FrameLayout ground = new FrameLayout(dialog.getContext());
        ground.setBackgroundColor(Color.BLACK);
        ground.addView(film, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER));
        ground.setOnClickListener(view -> controls.show());
        ground.setOnApplyWindowInsetsListener((view, insets) -> {
            final android.graphics.Insets edge = insets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
            return insets;
        });
        controls.setAnchorView(ground);
        film.setMediaController(controls);
        film.setKeepScreenOn(true);
        film.setOnPreparedListener(player -> {
            film.start();
            controls.show();
        });
        film.setOnErrorListener((player, what, extra) -> {
            dialog.dismiss();
            refused();
            return true;
        });
        film.setOnCompletionListener(player -> controls.show(0));
        dialog.setContentView(ground);
        dialog.setOnDismissListener(gone -> {
            controls.hide();
            film.stopPlayback();
            screen = null;
        });
        dialog.getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        screen = dialog;
        dialog.show();
        final WindowInsetsController bars = dialog.getWindow().getInsetsController();
        if (bars != null) {
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsets.Type.systemBars());
        }
        film.setVideoPath(file);
    }
}
