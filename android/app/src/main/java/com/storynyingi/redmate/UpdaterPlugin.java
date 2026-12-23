package com.storynyingi.redmate;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates a copy installed from GitHub. Android itself asks the player to confirm, and refuses any
 * APK not signed with our key. Store builds lack the install permission, so this stays off there.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String RELEASES = "https://github.com/nyingimaina/redmate/releases/download/";

    @PluginMethod
    public void status(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String name = getContext().getPackageName();
            PackageInfo info = pm.getPackageInfo(name, PackageManager.GET_PERMISSIONS);
            boolean allowed = false;
            if (info.requestedPermissions != null) {
                for (String p : info.requestedPermissions) allowed |= "android.permission.REQUEST_INSTALL_PACKAGES".equals(p);
            }
            @SuppressWarnings("deprecation")
            String installer = pm.getInstallerPackageName(name);
            if ("com.android.vending".equals(installer) || "org.fdroid.fdroid".equals(installer)) allowed = false;
            JSObject result = new JSObject();
            result.put("version", info.versionName);
            result.put("allowed", allowed);
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith(RELEASES)) { call.reject("Not a Redmate release"); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            call.reject("Allow installs from Redmate, then tap Update again.");
            return;
        }
        new Thread(() -> {
            try {
                File apk = new File(getContext().getCacheDir(), "update.apk");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                if (c.getResponseCode() != 200) throw new Exception("Download failed (" + c.getResponseCode() + ")");
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buffer = new byte[65536];
                    for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent open = new Intent(Intent.ACTION_VIEW)
                        .setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(open);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not download the update. Check your internet and try again.");
            }
        }).start();
    }
}
