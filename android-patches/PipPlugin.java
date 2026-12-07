package com.streammask.app;

import android.Manifest;
import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Rational;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Bridges the three native behaviours StreamMask needs from the web layer:
 * runtime permissions, Picture-in-Picture, and the camera foreground service.
 */
@CapacitorPlugin(
    name = "PipPlugin",
    permissions = {
        @Permission(
            alias = "camera",
            strings = { Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO }
        ),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class PipPlugin extends Plugin {

    /** Android only allows PiP aspect ratios between 1:2.39 and 2.39:1. */
    private static final double MIN_RATIO = 1.0 / 2.39;
    private static final double MAX_RATIO = 2.39;
    private static final int DEFAULT_ASPECT_W = 9;
    private static final int DEFAULT_ASPECT_H = 16;

    private static final int POST_NOTIFICATIONS_SDK = 33; // Android 13

    /* ------------------------------------------------------------------ *
     * Status
     * ------------------------------------------------------------------ */

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("platform", "android");
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("pipSupported", pipSupported());
        ret.put("inPip", inPip());
        ret.put("cameraPermission", granted(Manifest.permission.CAMERA));
        ret.put("microphonePermission", granted(Manifest.permission.RECORD_AUDIO));
        // Before Android 13 the notification permission does not exist and the
        // service notification is always shown, so report it as available.
        ret.put(
            "notificationPermission",
            Build.VERSION.SDK_INT < POST_NOTIFICATIONS_SDK || granted(Manifest.permission.POST_NOTIFICATIONS)
        );
        ret.put("foregroundServiceRunning", CameraForegroundService.isRunning());
        call.resolve(ret);
    }

    /* ------------------------------------------------------------------ *
     * Foreground service
     * ------------------------------------------------------------------ */

    @PluginMethod
    public void startForeground(PluginCall call) {
        if (!granted(Manifest.permission.CAMERA)) {
            call.reject("Camera permission is required before starting the foreground service");
            return;
        }
        try {
            CameraForegroundService.start(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to start the foreground service: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stopForeground(PluginCall call) {
        try {
            CameraForegroundService.stop(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to stop the foreground service: " + e.getMessage(), e);
        }
    }

    /* ------------------------------------------------------------------ *
     * Picture-in-Picture
     * ------------------------------------------------------------------ */

    @PluginMethod
    public void enterPip(PluginCall call) {
        if (!pipSupported()) {
            call.reject("Picture-in-Picture is not supported on this device");
            return;
        }

        final PictureInPictureParams params = buildParams(call, true);
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No foreground activity to put into Picture-in-Picture");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                activity.setPictureInPictureParams(params);
                boolean entered = activity.enterPictureInPictureMode(params);
                if (entered) {
                    call.resolve();
                } else {
                    call.reject("Could not enter Picture-in-Picture (the app must be in the foreground)");
                }
            } catch (Exception e) {
                call.reject("Picture-in-Picture failed: " + e.getMessage(), e);
            }
        });
    }

    /**
     * Arms Android 12+ auto-enter so swiping home drops straight into PiP
     * instead of killing the preview.
     */
    @PluginMethod
    public void armAutoPip(PluginCall call) {
        if (!pipSupported()) {
            call.reject("Picture-in-Picture is not supported on this device");
            return;
        }

        final PictureInPictureParams params = buildParams(call, true);
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No foreground activity to arm Picture-in-Picture on");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                activity.setPictureInPictureParams(params);
                call.resolve();
            } catch (Exception e) {
                call.reject("Unable to arm auto Picture-in-Picture: " + e.getMessage(), e);
            }
        });
    }

    /* ------------------------------------------------------------------ *
     * Helpers
     * ------------------------------------------------------------------ */

    private PictureInPictureParams buildParams(PluginCall call, boolean allowAutoEnter) {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder().setAspectRatio(
            aspectRatio(call)
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // PiP is the whole point of this app during a stream.
            builder.setAutoEnterEnabled(allowAutoEnter);
            builder.setSeamlessResizeEnabled(false);
        }

        return builder.build();
    }

    private Rational aspectRatio(PluginCall call) {
        Integer requestedW = call.getInt("aspectWidth", DEFAULT_ASPECT_W);
        Integer requestedH = call.getInt("aspectHeight", DEFAULT_ASPECT_H);
        int w = (requestedW == null || requestedW <= 0) ? DEFAULT_ASPECT_W : requestedW;
        int h = (requestedH == null || requestedH <= 0) ? DEFAULT_ASPECT_H : requestedH;

        double ratio = (double) w / (double) h;
        if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
            w = DEFAULT_ASPECT_W;
            h = DEFAULT_ASPECT_H;
        }

        int divisor = gcd(w, h);
        return new Rational(w / divisor, h / divisor);
    }

    private boolean pipSupported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && getContext()
            .getPackageManager()
            .hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private boolean inPip() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false;
        Activity activity = getActivity();
        return activity != null && activity.isInPictureInPictureMode();
    }

    private boolean granted(String permission) {
        Context context = getContext();
        return ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private static int gcd(int a, int b) {
        while (b != 0) {
            int t = b;
            b = a % b;
            a = t;
        }
        return a == 0 ? 1 : a;
    }
}
