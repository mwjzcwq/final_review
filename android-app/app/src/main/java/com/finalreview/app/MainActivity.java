package com.finalreview.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {

    private static final String PREF_NAME = "final_review_app_meta";
    private static final String KEY_EXTRACTED_CODE = "extracted_version_code";

    private WebView webView;
    private File siteDir;
    private long lastBackPressMs = 0L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        siteDir = new File(getFilesDir(), "site");
        ensureLocalSiteReady();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());

        File indexFile = new File(siteDir, "index.html");
        webView.loadUrl("file://" + indexFile.getAbsolutePath());

        // 启动后在后台静默检查 GitHub 最新题库（断网自动静默跳过，绝不阻塞离线使用）
        checkGitHubHotUpdateAsync();
    }

    /**
     * 首次安装或升级 APK 时，将内置 assets/site 完整释放到应用内部存储，
     * 这样既能 100% 离线秒开，又支持后续热更新直接覆盖 data.js。
     */
    private void ensureLocalSiteReady() {
        SharedPreferences prefs = getSharedPreferences(PREF_NAME, MODE_PRIVATE);
        int lastCode = prefs.getInt(KEY_EXTRACTED_CODE, -1);
        File indexFile = new File(siteDir, "index.html");

        if (!indexFile.exists() || lastCode != BuildConfig.VERSION_CODE) {
            try {
                copyAssetDir("site", siteDir);
                prefs.edit().putInt(KEY_EXTRACTED_CODE, BuildConfig.VERSION_CODE).apply();
            } catch (IOException e) {
                e.printStackTrace();
            }
        }
    }

    private void copyAssetDir(String assetPath, File outDir) throws IOException {
        AssetManager am = getAssets();
        String[] list = am.list(assetPath);
        if (list == null || list.length == 0) {
            File parent = outDir.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            try (InputStream in = am.open(assetPath);
                 FileOutputStream out = new FileOutputStream(outDir)) {
                byte[] buf = new byte[8192];
                int len;
                while ((len = in.read(buf)) > 0) {
                    out.write(buf, 0, len);
                }
            }
            return;
        }
        if (!outDir.exists()) {
            outDir.mkdirs();
        }
        for (String name : list) {
            copyAssetDir(assetPath + "/" + name, new File(outDir, name));
        }
    }

    /**
     * 后台多源静默检测 GitHub 上的 site/version.json，有新版则下载 site/data.js 原子覆盖。
     */
    private void checkGitHubHotUpdateAsync() {
        final String repo = BuildConfig.GITHUB_REPO;
        final String branch = BuildConfig.GITHUB_BRANCH;
        if (repo == null || repo.isEmpty() || repo.contains("YOUR_GITHUB_USER")) {
            return;
        }

        new Thread(() -> {
            try {
                String localVersion = readLocalVersion();
                String remoteVersionJson = fetchFromMirrors(repo, branch, "site/version.json");
                if (remoteVersionJson == null) {
                    return; // 断网或超时，静默跳过
                }

                JSONObject remoteObj = new JSONObject(remoteVersionJson);
                String remoteVersion = remoteObj.optString("version", "").trim();
                String notes = remoteObj.optString("notes", "题库与考点已更新").trim();

                if (remoteVersion.isEmpty() || remoteVersion.equals(localVersion)) {
                    return; // 已是最新
                }

                String newDataJs = fetchFromMirrors(repo, branch, "site/data.js");
                if (newDataJs == null || !newDataJs.contains("window.REVIEW_DATA")) {
                    return; // 校验不通过，拒绝覆盖以防损坏本地题库
                }

                // 原子写入 data.js 与 version.json
                writeFileAtomically(new File(siteDir, "data.js"), newDataJs);
                writeFileAtomically(new File(siteDir, "version.json"), remoteVersionJson);

                mainHandler.post(() -> showUpdateDialog(remoteVersion, notes));
            } catch (Exception ignored) {
                // 静默忽略任何网络/解析异常，保证离线体验零干扰
            }
        }).start();
    }

    private String readLocalVersion() {
        File verFile = new File(siteDir, "version.json");
        if (!verFile.exists()) return "";
        try (FileInputStream fis = new FileInputStream(verFile);
             BufferedReader br = new BufferedReader(new InputStreamReader(fis, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            JSONObject obj = new JSONObject(sb.toString());
            return obj.optString("version", "").trim();
        } catch (Exception e) {
            return "";
        }
    }

    private String fetchFromMirrors(String repo, String branch, String relPath) {
        long ts = System.currentTimeMillis();
        String[] urls = new String[] {
            // 优先走国内校园网/运营商直连更稳的 jsDelivr 与国内镜像，最后兜底 GitHub Raw
            "https://cdn.jsdelivr.net/gh/" + repo + "@" + branch + "/" + relPath + "?t=" + ts,
            "https://fastly.jsdelivr.net/gh/" + repo + "@" + branch + "/" + relPath + "?t=" + ts,
            "https://ghproxy.net/https://raw.githubusercontent.com/" + repo + "/" + branch + "/" + relPath,
            "https://raw.githubusercontent.com/" + repo + "/" + branch + "/" + relPath + "?t=" + ts
        };
        for (String urlStr : urls) {
            String content = httpGet(urlStr);
            if (content != null && !content.trim().isEmpty()) {
                return content;
            }
        }
        return null;
    }

    private String httpGet(String urlStr) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(5000);
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "FinalReviewApp/1.0");
            if (conn.getResponseCode() != 200) {
                return null;
            }
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line).append('\n');
                }
                return sb.toString();
            }
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void writeFileAtomically(File target, String content) throws IOException {
        File tmp = new File(target.getParentFile(), target.getName() + ".tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
            fos.flush();
        }
        if (target.exists()) {
            target.delete();
        }
        if (!tmp.renameTo(target)) {
            throw new IOException("Atomic rename failed for " + target.getName());
        }
    }

    private void showUpdateDialog(String version, String notes) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
                .setTitle("发现最新题库 v" + version)
                .setMessage(notes + "\n\n点击“立即刷新”即可生效（你的背诵进度和标星不会丢失）。")
                .setPositiveButton("立即刷新", (dialog, which) -> {
                    webView.reload();
                    Toast.makeText(this, "已更新至最新题库 v" + version, Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("稍后", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 1800) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "再按一次返回键退出复习站", Toast.LENGTH_SHORT).show();
        }
    }
}
