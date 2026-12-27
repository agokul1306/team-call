package in.teamcall.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

/** What the web side can ask the phone to do. See src/phone.ts. */
@CapacitorPlugin(name = "TeamAlert", permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class TeamAlertPlugin extends Plugin {

    private static TeamAlertPlugin instance;
    private static String launchQid;
    private static int launchPick = -1;

    @Override
    public void load() {
        instance = this;
    }

    static synchronized void setLaunch(String qid, int pick) {
        launchQid = qid;
        launchPick = pick;
    }

    static void ping() {
        TeamAlertPlugin p = instance;
        if (p != null) p.notifyListeners("alert", new JSObject());
    }

    @PluginMethod
    public void takeLaunch(PluginCall call) {
        JSObject out = new JSObject();
        synchronized (TeamAlertPlugin.class) {
            if (launchQid != null) out.put("qid", launchQid);
            if (launchPick >= 0) out.put("pick", launchPick);
            launchQid = null;
            launchPick = -1;
        }
        call.resolve(out);
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject out = new JSObject();
        out.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        out.put("fullScreen", Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent());
        out.put("overlay", Settings.canDrawOverlays(c));
        out.put("battery", c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()));
        call.resolve(out);
    }

    @PluginMethod
    public void open(PluginCall call) {
        Uri app = Uri.parse("package:" + getContext().getPackageName());
        String which = call.getString("which", "app");
        if ("notifications".equals(which)) {
            if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "afterNotifications");
                return;
            }
            openNotificationSettings();
        } else if ("fullScreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
            show(new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app));
        } else if ("overlay".equals(which)) {
            show(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, app));
        } else if ("battery".equals(which)) {
            show(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app));
        } else {
            show(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        }
        call.resolve();
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        // Refused for good: Android will not ask again, so open the settings page instead.
        if (getPermissionState("notifications") == PermissionState.DENIED) openNotificationSettings();
        call.resolve();
    }

    private void openNotificationSettings() {
        if (Build.VERSION.SDK_INT >= 26) {
            show(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        } else {
            show(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())));
        }
    }

    private void show(Intent intent) {
        try {
            getActivity().startActivity(intent);
        } catch (android.content.ActivityNotFoundException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
    }

    @PluginMethod
    public void token(PluginCall call) {
        if (FirebaseApp.getApps(getContext()).isEmpty()) {
            call.reject("Firebase is not set up in this build.");
            return;
        }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (task.isSuccessful()) call.resolve(new JSObject().put("token", task.getResult()));
            else call.reject("Could not get a push token.", task.getException());
        });
    }

    @PluginMethod
    public void test(PluginCall call) {
        AskService.test(getContext(), Boolean.TRUE.equals(call.getBoolean("soft", false)));
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        String qid = call.getString("qid");
        if (qid != null) getContext().getSystemService(NotificationManager.class).cancel(qid, 1);
        getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).overLockScreen(false));
        call.resolve();
    }
}
