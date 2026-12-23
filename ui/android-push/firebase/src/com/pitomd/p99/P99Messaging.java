package com.pitomd.p99;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.HashMap;
import java.util.Map;

public final class P99Messaging extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        P99Push.keepToken(this, token);
        P99Push.heard(token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        final Map<String, String> data = message.getData();
        if ("prove".equals(data.get("type"))) {
            P99Push.prove(data.get("challenge"));
            return;
        }
        if ("read".equals(data.get("type"))) {
            P99Push.clear(this, data);
            return;
        }
        if (data.containsKey("title")) {
            P99Push.show(this, data);
            return;
        }
        final RemoteMessage.Notification notice = message.getNotification();
        if (notice == null)
            return;
        final Map<String, String> older = new HashMap<>(data);
        older.put("title", notice.getTitle());
        older.put("body", notice.getBody());
        older.put("tag", notice.getTag());
        older.put("channel", P99Push.CHANNEL);
        P99Push.show(this, older);
    }
}
