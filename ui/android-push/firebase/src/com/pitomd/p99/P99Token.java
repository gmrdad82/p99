package com.pitomd.p99;

import android.content.Context;
import android.util.Log;
import com.google.firebase.messaging.FirebaseMessaging;

final class P99Token {
    private P99Token() {}

    static final boolean AVAILABLE = true;

    static void fetch(Context context) {
        final FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(true);
        messaging.getToken().addOnCompleteListener(task -> {
            if (task.isSuccessful()) {
                P99Push.keepToken(context, task.getResult());
                P99Push.heard(task.getResult());
            }
            else
                Log.w("P99", "push: Firebase gave no registration token");
        });
    }
}
