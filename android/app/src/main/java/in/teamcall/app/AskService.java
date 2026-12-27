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
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;

/** Receives a question and puts it in front of the player. */
public class AskService extends FirebaseMessagingService {

    // Android fixes a channel's sound once it exists, so a new sound needs a new channel name.
    static final String ASK = "questions-horn";
    static final String NOTE = "captain-notes";
    // About 10 seconds of buzzing, in step with the ring. Both stop when the player answers.
    static final long[] BUZZ = { 0, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700, 500, 700, 300, 700 };

    @Override
    public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();
        String qid = data.get("qid");
        if (qid == null) return;
        boolean info = "info".equals(data.get("kind")); // a note for the captain: no full screen
        notifyPlayer(qid, data, info);
        if (MainActivity.visible) {
            TeamAlertPlugin.ping(); // already open: ring, and show the question straight away
            return;
        }
        if (info) return;
        // With "appear on top" allowed, open over whatever is on screen, but never over a phone call.
        AudioManager audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (Settings.canDrawOverlays(this) && audio.getMode() == AudioManager.MODE_NORMAL) {
            try {
                startActivity(intent(qid, -1, true));
            } catch (RuntimeException e) {
                Log.w("TeamCall", "Could not open over other apps; the notification is still there", e);
            }
        }
    }

    private Intent intent(String qid, int pick, boolean alert) {
        return new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("qid", qid)
            .putExtra("pick", pick)
            .putExtra("alert", alert);
    }

    private PendingIntent pending(String qid, int pick, boolean alert) {
        return PendingIntent.getActivity(this, (qid + pick + alert).hashCode(), intent(qid, pick, alert),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void notifyPlayer(String qid, Map<String, String> data, boolean info) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        Uri ring = Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.ask);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.deleteNotificationChannel("questions"); // from earlier versions
            manager.deleteNotificationChannel("questions-ring");
            NotificationChannel ask = new NotificationChannel(ASK, "Team questions", NotificationManager.IMPORTANCE_HIGH);
            ask.setSound(ring, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ask.enableVibration(true);
            ask.setVibrationPattern(BUZZ);
            manager.createNotificationChannel(ask);
            manager.createNotificationChannel(new NotificationChannel(NOTE, "Notes for captains", NotificationManager.IMPORTANCE_HIGH));
        }
        NotificationCompat.Builder note = new NotificationCompat.Builder(this, info ? NOTE : ASK)
            .setSmallIcon(R.drawable.ic_ball)
            .setColor(0xFFA80F28)
            .setContentTitle(data.get("title"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("body")))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setOngoing(!info)
            .setAutoCancel(info)
            .setContentIntent(pending(qid, -1, false));
        if (info) note.setDefaults(NotificationCompat.DEFAULT_ALL);
        else note.setSound(ring).setVibrate(BUZZ).setFullScreenIntent(pending(qid, -1, true), true);
        try {
            JSONArray options = new JSONArray(data.get("options"));
            for (int i = 0; i < Math.min(options.length(), 3); i++) {
                note.addAction(0, options.getString(i), pending(qid, i, false));
            }
        } catch (JSONException | NullPointerException e) {
            Log.w("TeamCall", "Question came without answers; tapping it still opens the app", e);
        }
        manager.notify(info ? "info-" + qid : qid, 1, note.build());
    }
}
