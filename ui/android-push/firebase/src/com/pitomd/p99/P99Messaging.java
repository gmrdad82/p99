package com.pitomd.p99;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public final class P99Messaging extends FirebaseMessagingService {
    @Override
    public void onNewToken(String token) {
        P99Push.heard(token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        final RemoteMessage.Notification notice = message.getNotification();
        final Map<String, String> data = message.getData();
        if (notice == null)
            return;
        P99Push.show(this, notice.getTitle(), notice.getBody(), data.get(P99Push.LINK), notice.getTag());
    }
}
