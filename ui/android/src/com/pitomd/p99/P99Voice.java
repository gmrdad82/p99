package com.pitomd.p99;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

public final class P99Voice {
    private P99Voice() {}

    private static final int OVER = 0;
    private static final int BROKEN = 1;
    private static final int INTERRUPTED = 2;
    private static final AudioAttributes SPEECH = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();

    private static MediaRecorder recorder = null;
    private static MediaPlayer player = null;
    private static AudioManager manager = null;
    private static AudioFocusRequest focus = null;

    private static native void told(int what);

    private static boolean hold(Context context) {
        letGo();
        manager = context.getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(SPEECH)
            .setOnAudioFocusChangeListener(change -> {
                if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT)
                    told(INTERRUPTED);
            }).build();
        return manager.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    private static void letGo() {
        if (manager != null && focus != null)
            manager.abandonAudioFocusRequest(focus);
        focus = null;
    }

    public static synchronized boolean record(Context context, String file, int rate, int bits) {
        finish();
        pause();
        if (!hold(context)) {
            letGo();
            return false;
        }
        final MediaRecorder made = new MediaRecorder(context);
        try {
            made.setAudioSource(MediaRecorder.AudioSource.MIC);
            made.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            made.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            made.setAudioChannels(1);
            made.setAudioSamplingRate(rate);
            made.setAudioEncodingBitRate(bits);
            made.setOutputFile(new File(file));
            made.prepare();
            made.start();
            recorder = made;
            return true;
        } catch (IOException | RuntimeException e) {
            made.release();
            letGo();
            return false;
        }
    }

    public static synchronized boolean finish() {
        if (recorder == null)
            return false;
        final MediaRecorder was = recorder;
        recorder = null;
        try {
            was.stop();
            return true;
        } catch (RuntimeException e) {
            return false;
        } finally {
            was.release();
            letGo();
        }
    }

    public static synchronized boolean play(Context context, String file, int from) {
        pause();
        if (!hold(context)) {
            letGo();
            return false;
        }
        final MediaPlayer made = new MediaPlayer();
        try (FileInputStream in = new FileInputStream(file)) {
            made.setAudioAttributes(SPEECH);
            made.setDataSource(in.getFD());
            made.setOnCompletionListener(p -> done(p, OVER));
            made.setOnErrorListener((p, what, extra) -> { done(p, BROKEN); return true; });
            made.prepare();
            if (from > 0)
                made.seekTo(from, MediaPlayer.SEEK_CLOSEST);
            made.start();
            player = made;
            return true;
        } catch (IOException | RuntimeException e) {
            made.release();
            letGo();
            return false;
        }
    }

    private static synchronized void done(MediaPlayer which, int what) {
        if (which != player)
            return;
        pause();
        told(what);
    }

    public static synchronized void pause() {
        if (player == null)
            return;
        player.release();
        player = null;
        letGo();
    }

    public static synchronized int at() {
        return player == null ? -1 : player.getCurrentPosition();
    }
}
