package in.teamcall.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;

/** Receives a question and puts it in front of the player. */
public class AskService extends FirebaseMessagingService {

    // Android fixes a channel's sound once it exists, so a new sound needs a new channel name.
    static final String ASK = "questions-horn";
    static final String SOFT = "updates-soft";
    // About 10 seconds of buzzing, in step with the ring. Both stop when the player answers.
    static final long[] BUZZ = { 0, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700 };

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        String qid = data.get("qid");
        if (qid == null) return;
        boolean info = "info".equals(data.get("kind")); // a note for the captain: no full screen
        notifyPlayer(this, qid, data, info);
        if (MainActivity.visible) {
            TeamAlertPlugin.ping(); // already open: ring, and show the question straight away
            return;
        }
        if (info) return;
        // With "appear on top" allowed, open over whatever is on screen, but never over a phone call.
        AudioManager audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (Settings.canDrawOverlays(this) && audio.getMode() == AudioManager.MODE_NORMAL) {
            try {
                startActivity(intent(this, qid, -1, true));
            } catch (RuntimeException e) {
                Log.w("TeamCall", "Could not open over other apps; the notification is still there", e);
            }
        }
    }

    private static Intent intent(Context c, String qid, int pick, boolean alert) {
        return new Intent(c, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("qid", qid)
            .putExtra("pick", pick)
            .putExtra("alert", alert);
    }

    private static PendingIntent pending(Context c, String qid, int pick, boolean alert) {
        return PendingIntent.getActivity(c, (qid + pick + alert).hashCode(), intent(c, qid, pick, alert),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The horn as a real question would sound it, or the soft sound of an update. */
    static void test(Context c, boolean soft) {
        Map<String, String> data = new HashMap<>();
        data.put("title", "This is a test");
        data.put("kind", soft ? "update" : "match");
        data.put("body", soft ? "An update sounds like this." : "A question from your captain sounds like this.");
        data.put("options", "[]");
        notifyPlayer(c, "test", data, false);
    }

    private static void notifyPlayer(Context c, String qid, Map<String, String> data, boolean info) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        // The horn is only for questions that need an answer. Updates and notes get a short, soft sound.
        boolean soft = info || "update".equals(data.get("kind"));
        Uri ring = Uri.parse("android.resource://" + c.getPackageName() + "/" + (soft ? R.raw.soft : R.raw.ask));
        long[] buzz = soft ? new long[] { 0, 90 } : BUZZ;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.deleteNotificationChannel("questions"); // from earlier versions
            manager.deleteNotificationChannel("questions-ring");
            manager.deleteNotificationChannel("captain-notes");
            NotificationChannel ask = new NotificationChannel(soft ? SOFT : ASK, soft ? "Updates and reminders (soft)" : "Questions to answer (horn)", NotificationManager.IMPORTANCE_HIGH);
            ask.setSound(ring, new AudioAttributes.Builder()
                .setUsage(soft ? AudioAttributes.USAGE_NOTIFICATION : AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ask.enableVibration(true);
            ask.setVibrationPattern(buzz);
            manager.createNotificationChannel(ask);
        }
        NotificationCompat.Builder note = new NotificationCompat.Builder(c, soft ? SOFT : ASK)
            .setSmallIcon(R.drawable.ic_ball)
            .setColor(0xFFA80F28)
            .setContentTitle(data.get("title"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("body")))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setOngoing(!info && !qid.equals("test"))
            .setAutoCancel(info || qid.equals("test"))
            .setContentIntent(pending(c, qid, -1, false));
        note.setSound(ring).setVibrate(buzz);
        if (!info && !qid.equals("test")) note.setFullScreenIntent(pending(c, qid, -1, true), true);
        try {
            JSONArray options = new JSONArray(data.get("options"));
            for (int i = 0; i < Math.min(options.length(), 3); i++) {
                note.addAction(0, options.getString(i), pending(c, qid, i, false));
            }
        } catch (JSONException | NullPointerException e) {
            Log.w("TeamCall", "Question came without answers; tapping it still opens the app", e);
        }
        manager.notify(info ? "info-" + qid : qid, 1, note.build());
    }
}
