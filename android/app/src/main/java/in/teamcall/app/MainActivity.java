package in.teamcall.app;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** True while the app is on screen, so an alert does not need to pop up again. */
    static volatile boolean visible = false;

    private boolean restoring = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TeamAlertPlugin.class);
        restoring = savedInstanceState != null;
        super.onCreate(savedInstanceState); // Capacitor passes the first intent to onNewIntent from here
        restoring = false;
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // The web side says whether it used the press. It always does while a question waits.
                getBridge().getWebView().evaluateJavascript("window.tcBack ? window.tcBack() : false", used -> {
                    if (!"true".equals(used)) moveTaskToBack(true);
                });
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        read(intent);
        TeamAlertPlugin.ping();
    }

    private void read(Intent intent) {
        // Android can hand back an old alert when it reopens the app. Acting on it would undo a changed answer.
        if (restoring || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String qid = intent.getStringExtra("qid");
        overLockScreen(intent.getBooleanExtra("alert", false));
        if (qid != null) TeamAlertPlugin.setLaunch(qid, intent.getIntExtra("pick", -1));
        intent.removeExtra("qid");
    }

    void overLockScreen(boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(on);
            setTurnScreenOn(on);
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        visible = true;
    }

    @Override
    public void onStop() {
        visible = false;
        super.onStop();
    }
}
