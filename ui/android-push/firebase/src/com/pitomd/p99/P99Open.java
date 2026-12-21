package com.pitomd.p99;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

public final class P99Open extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        final Intent asked = getIntent();
        P99Push.open(asked == null ? null : asked.getStringExtra(P99Push.LINK));
        final Intent app = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (app != null) {
            app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
            startActivity(app);
        }
        finish();
    }
}
