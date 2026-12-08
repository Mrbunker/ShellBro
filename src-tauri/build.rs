fn main() {
    println!("cargo:rerun-if-changed=Info.plist");
    println!("cargo:rerun-if-changed=icons/icon.png");
    println!("cargo:rerun-if-changed=icons/icon.icns");
    for name in ["site-css", "mobile-screen", "url-policy"] {
        println!("cargo:rerun-if-changed=../src/host/{name}.ts");
    }
    println!("cargo:rerun-if-changed=../scripts/build-native.ts");
    println!("cargo:rerun-if-changed=../scripts/page-script.ts");
    println!("cargo:rerun-if-changed=../package-lock.json");
    let status = std::process::Command::new("node")
        .args(["--import", "tsx", "../scripts/build-native.ts"])
        .arg(std::env::var("OUT_DIR").expect("Cargo OUT_DIR"))
        .status()
        .expect("原生网页脚本需要 Node.js 和 npm ci 安装的开发依赖");
    assert!(status.success(), "TypeScript 原生网页脚本编译失败");
    tauri_build::build()
}
