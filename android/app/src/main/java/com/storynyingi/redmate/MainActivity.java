package com.storynyingi.redmate;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NearbyPlugin.class);
        registerPlugin(UpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        // The page picks light or dark; the system bars follow. Registered before the page's next load.
        getBridge().getWebView().addJavascriptInterface(new Bars(), "bcBars");
        invitation = wordsIn(getIntent());
        getBridge().getWebView().addJavascriptInterface(new Links(), "bcLink");
        getBridge().getWebView().reload();
        // Back closes whatever the page has open; only with nothing open does it leave the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                final OnBackPressedCallback self = this;
                getBridge().getWebView().evaluateJavascript("!!(window.__back && window.__back())", handled -> {
                    if ("true".equals(handled)) return;
                    self.setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    self.setEnabled(true);
                });
            }
        });
    }

    private volatile String invitation = "";

    /** The words of an invite link, or nothing; only letters, digits and dashes get through. */
    private static String wordsIn(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !"redmate".equals(data.getScheme()) || data.getLastPathSegment() == null) return "";
        String words = data.getLastPathSegment();
        return words.matches("[0-9a-z-]{1,80}") ? words : "";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String words = wordsIn(intent);
        if (!words.isEmpty()) getBridge().getWebView().evaluateJavascript("window.__join && window.__join('" + words + "')", null);
    }

    private class Links {
        @JavascriptInterface
        public String take() {
            String words = invitation;
            invitation = "";
            return words;
        }
    }

    private class Bars {
        @JavascriptInterface
        public void set(boolean light, String bg) {
            runOnUiThread(() -> {
                int colour;
                try { colour = Color.parseColor(bg); } catch (IllegalArgumentException e) { return; } // the style's --bg
                getWindow().setStatusBarColor(colour);
                getWindow().setNavigationBarColor(colour);
                getWindow().getDecorView().setBackgroundColor(colour);
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                c.setAppearanceLightStatusBars(light);
                c.setAppearanceLightNavigationBars(light);
            });
        }
    }
}
