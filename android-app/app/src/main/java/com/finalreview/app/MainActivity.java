package com.finalreview.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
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
import java.util.LinkedHashMap;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String PREF_NAME = "final_review_app_meta";
    private static final String KEY_EXTRACTED_CODE = "extracted_version_code";

    // 全量热更新文件清单：改题库、改样式、加导图、加算法可视化全都能热更新，免重装 APK！
    private static final String[] HOT_UPDATE_FILES = new String[] {
        "index.html",
        "styles.css",
        "app.js",
        "algo.js",
        "data.js"
    };

    private WebView webView;
    private File siteDir;
    private long lastBackPressMs = 0L;
    private volatile boolean isCheckingUpdate = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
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
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        webView.addJavascriptInterface(new UpdaterBridge(), "AndroidUpdater");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());

        File indexFile = new File(siteDir, "index.html");
        webView.loadUrl("file://" + indexFile.getAbsolutePath());

        // 启动时在后台静默检查一次热更新（断网自动跳过）
        checkGitHubHotUpdateAsync(false);
    }

    /**
     * 提供给前端“设置 -> 立即检查更新”按钮调用的原生桥接对象
     */
    private class UpdaterBridge {
        @JavascriptInterface
        public String getVersionSummary() {
            String dataVer = readLocalVersion();
            if (dataVer.isEmpty()) dataVer = "内置版";
            return "App v" + BuildConfig.VERSION_NAME + " · 题库 v" + dataVer;
        }

        @JavascriptInterface
        public void checkUpdateManual() {
            checkGitHubHotUpdateAsync(true);
        }
    }

    private void notifyWebStatus(String msg, boolean done) {
        mainHandler.post(() -> {
            if (webView == null || isFinishing() || isDestroyed()) return;
            String safeMsg = JSONObject.quote(msg);
            webView.evaluateJavascript(
                    "if(window.__onUpdateStatus){window.__onUpdateStatus(" + safeMsg + "," + done + ");}",
                    null
            );
        });
    }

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
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (InputStream in = am.open(assetPath);
                 FileOutputStream out = new FileOutputStream(outDir)) {
                byte[] buf = new byte[8192];
                int len;
                while ((len = in.read(buf)) > 0) out.write(buf, 0, len);
            }
            return;
        }
        if (!outDir.exists()) outDir.mkdirs();
        for (String name : list) {
            copyAssetDir(assetPath + "/" + name, new File(outDir, name));
        }
    }

    private void checkGitHubHotUpdateAsync(boolean manual) {
        if (isCheckingUpdate) {
            if (manual) notifyWebStatus("正在检查更新中，请稍候…", false);
            return;
        }

        final String repo = BuildConfig.GITHUB_REPO;
        final String branch = BuildConfig.GITHUB_BRANCH;
        if (repo == null || repo.isEmpty() || repo.contains("YOUR_GITHUB_USER")) {
            if (manual) notifyWebStatus("未配置远端仓库地址。", true);
            return;
        }

        isCheckingUpdate = true;
        new Thread(() -> {
            try {
                String localVersion = readLocalVersion();
                if (manual) notifyWebStatus("正在连接国内加速节点查询最新版本…", false);

                MirrorResult verRes = fetchFromMirrors(repo, branch, "site/version.json");
                if (verRes == null) {
                    if (manual) {
                        notifyWebStatus("⚠️ 连接更新节点失败（请确认手机已联网，稍后再试）。\n本地离线题库可正常使用。", true);
                    }
                    return;
                }

                JSONObject remoteObj = new JSONObject(verRes.content);
                String remoteVersion = remoteObj.optString("version", "").trim();
                String notes = remoteObj.optString("notes", "题库与界面功能已更新").trim();

                if (remoteVersion.isEmpty() || remoteVersion.equals(localVersion)) {
                    if (manual) {
                        notifyWebStatus("✅ 当前已是最新版本 v" + localVersion + "（节点：" + verRes.sourceName + "）\n" + notes, true);
                    }
                    return;
                }

                // 拉取全部前端核心文件到内存，全部校验通过后再原子覆盖！
                Map<String, String> downloaded = new LinkedHashMap<>();
                for (int i = 0; i < HOT_UPDATE_FILES.length; i++) {
                    String fname = HOT_UPDATE_FILES[i];
                    if (manual) {
                        notifyWebStatus("发现新版本 v" + remoteVersion + "，正在下载 (" + (i + 1) + "/" + HOT_UPDATE_FILES.length + ")：" + fname + " …", false);
                    }
                    MirrorResult fileRes = fetchFromMirrors(repo, branch, "site/" + fname);
                    if (fileRes == null || fileRes.content.trim().isEmpty()) {
                        if (manual) notifyWebStatus("⚠️ 下载 " + fname + " 失败，已保留原本地版本不受影响。", true);
                        return;
                    }
                    if ("data.js".equals(fname) && !fileRes.content.contains("window.REVIEW_DATA")) {
                        if (manual) notifyWebStatus("⚠️ 校验 data.js 完整性失败，已取消覆盖。", true);
                        return;
                    }
                    downloaded.put(fname, fileRes.content);
                }

                // 全部下载校验通过，原子写入本地 site/ 目录
                for (Map.Entry<String, String> entry : downloaded.entrySet()) {
                    writeFileAtomically(new File(siteDir, entry.getKey()), entry.getValue());
                }
                writeFileAtomically(new File(siteDir, "version.json"), verRes.content);

                if (manual) {
                    notifyWebStatus("🎉 已成功下载 v" + remoteVersion + "（全量页面与题库）！请在弹窗点击立即刷新。", true);
                }
                mainHandler.post(() -> showUpdateDialog(remoteVersion, notes));
            } catch (Exception e) {
                if (manual) {
                    notifyWebStatus("⚠️ 检查更新出错：" + e.getMessage(), true);
                }
            } finally {
                isCheckingUpdate = false;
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

    private static class MirrorResult {
        final String sourceName;
        final String content;
        MirrorResult(String sourceName, String content) {
            this.sourceName = sourceName;
            this.content = content;
        }
    }

    private MirrorResult fetchFromMirrors(String repo, String branch, String relPath) {
        long ts = System.currentTimeMillis();
        String[][] mirrors = new String[][] {
            { "jsDelivr 国内", "https://cdn.jsdelivr.net/gh/" + repo + "@" + branch + "/" + relPath + "?t=" + ts },
            { "Fastly CDN", "https://fastly.jsdelivr.net/gh/" + repo + "@" + branch + "/" + relPath + "?t=" + ts },
            { "GHProxy 镜像", "https://ghproxy.net/https://raw.githubusercontent.com/" + repo + "/" + branch + "/" + relPath },
            { "GitHub Raw", "https://raw.githubusercontent.com/" + repo + "/" + branch + "/" + relPath + "?t=" + ts }
        };
        for (String[] m : mirrors) {
            String content = httpGet(m[1]);
            if (content != null && !content.trim().isEmpty()) {
                return new MirrorResult(m[0], content);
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
            conn.setConnectTimeout(3500);
            conn.setReadTimeout(6000);
            conn.setUseCaches(false);
            conn.setRequestProperty("User-Agent", "FinalReviewApp/1.2");
            if (conn.getResponseCode() != 200) return null;
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line).append('\n');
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
        if (target.exists()) target.delete();
        if (!tmp.renameTo(target)) {
            throw new IOException("Atomic rename failed for " + target.getName());
        }
    }

    private void showUpdateDialog(String version, String notes) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
                .setTitle("发现最新内容 v" + version)
                .setMessage(notes + "\n\n点击“立即刷新”即可生效（背诵进度、标星与答题记录不会丢失）。")
                .setPositiveButton("立即刷新", (dialog, which) -> {
                    webView.clearCache(true);
                    File indexFile = new File(siteDir, "index.html");
                    webView.loadUrl("file://" + indexFile.getAbsolutePath());
                    Toast.makeText(this, "已更新至 v" + version, Toast.LENGTH_SHORT).show();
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
