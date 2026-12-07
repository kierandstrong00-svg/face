package com.streammask.app;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Must be registered before super.onCreate() so the bridge picks it up.
        registerPlugin(PipPlugin.class);
        super.onCreate(savedInstanceState);

        // Streaming sessions are long: never let the display sleep mid-broadcast.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    /**
     * Lets the web layer react to real PiP state instead of guessing from the
     * viewport size (which is unreliable across OEMs).
     */
    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        dispatchPipState(isInPictureInPictureMode);
    }

    private void dispatchPipState(final boolean active) {
        if (getBridge() == null || getBridge().getWebView() == null) return;

        final String js =
            "window.dispatchEvent(new CustomEvent('streammask:pipchange',{detail:{active:" + active + "}}));";

        getBridge()
            .getWebView()
            .post(
                new Runnable() {
                    @Override
                    public void run() {
                        if (getBridge() != null && getBridge().getWebView() != null) {
                            getBridge().getWebView().evaluateJavascript(js, null);
                        }
                    }
                }
            );
    }
}
