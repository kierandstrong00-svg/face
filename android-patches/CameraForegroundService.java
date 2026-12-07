package com.streammask.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps the WebView camera session alive while StreamMask is in
 * Picture-in-Picture or briefly backgrounded.
 *
 * Android 14 requires the foreground service type to match the permissions the
 * app actually holds, otherwise startForeground() throws — so the type flags
 * are derived at runtime from the granted permissions.
 */
public class CameraForegroundService extends Service {

    public static final String CHANNEL_ID = "streammask_live";
    private static final int NOTIFICATION_ID = 4041;

    private static volatile boolean running = false;

    public static void start(Context context) {
        ContextCompat.startForegroundService(context, new Intent(context, CameraForegroundService.class));
    }

    public static void stop(Context context) {
        context.stopService(new Intent(context, CameraForegroundService.class));
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "StreamMask live feed",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Keeps the camera preview and AI mask running in the background.");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildNotification();
        int serviceTypes = foregroundServiceTypes();

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && serviceTypes != 0) {
                startForeground(NOTIFICATION_ID, notification, serviceTypes);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            running = true;
        } catch (Exception e) {
            // Android 12+ refuses to start a foreground service from the background;
            // Android 14 throws if camera/mic access was revoked mid-session.
            running = false;
            stopSelf();
            return START_NOT_STICKY;
        }

        return START_NOT_STICKY;
    }

    /**
     * Only claim the service types we are actually allowed to use; declaring a
     * type whose permission is missing is a fatal SecurityException on Android 14.
     */
    private int foregroundServiceTypes() {
        int types = 0;

        if (granted(Manifest.permission.CAMERA)) {
            types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
        }
        if (granted(Manifest.permission.RECORD_AUDIO)) {
            types |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
        }

        return types;
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private Notification buildNotification() {
        Intent openApp = new Intent(this, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, openApp, pendingFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("StreamMask is live")
            .setContentText("Face mask and 1.5s privacy buffer running")
            .setSmallIcon(R.drawable.ic_stat_streammask)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_SECRET)
            .build();
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
