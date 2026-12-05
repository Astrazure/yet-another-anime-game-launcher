// 给 Neutralino 运行时补一套标准的 macOS 菜单。
// 运行时本身不建 NSMenu，所以菜单栏除了应用名什么都没有，⌘Q / ⌘W / ⌘C 这些
// 快捷键也不会生效（macOS 的快捷键是挂在菜单项的 keyEquivalent 上的）。
//
// 用法：编译成 dylib，通过 DYLD_INSERT_LIBRARIES 注入（App 未签名，可注入）。

#import <Cocoa/Cocoa.h>

static BOOL isChinese(void) {
    NSString *lang = [[NSLocale preferredLanguages] firstObject] ?: @"en";
    return [lang hasPrefix:@"zh"];
}

static NSMenuItem *add(NSMenu *menu, NSString *title, SEL action, NSString *key) {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:action keyEquivalent:key];
    [menu addItem:item];
    return item;
}

static void buildMenu(void) {
    BOOL zh = isChinese();
    NSString *appName = [[NSProcessInfo processInfo] processName];
    NSMenu *mainMenu = [[NSMenu alloc] initWithTitle:@""];

    // 应用菜单
    NSMenuItem *appItem = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
    [mainMenu addItem:appItem];
    NSMenu *appMenu = [[NSMenu alloc] initWithTitle:appName];
    appItem.submenu = appMenu;

    add(appMenu,
        zh ? [NSString stringWithFormat:@"关于 %@", appName]
           : [NSString stringWithFormat:@"About %@", appName],
        @selector(orderFrontStandardAboutPanel:), @"");
    [appMenu addItem:[NSMenuItem separatorItem]];
    add(appMenu, zh ? @"服务" : @"Services", nil, @"");
    [appMenu addItem:[NSMenuItem separatorItem]];
    add(appMenu,
        zh ? [NSString stringWithFormat:@"隐藏 %@", appName]
           : [NSString stringWithFormat:@"Hide %@", appName],
        @selector(hide:), @"h");
    add(appMenu, zh ? @"隐藏其他" : @"Hide Others", @selector(hideOtherApplications:), @"h")
        .keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    add(appMenu, zh ? @"全部显示" : @"Show All", @selector(unhideAllApplications:), @"");
    [appMenu addItem:[NSMenuItem separatorItem]];
    add(appMenu,
        zh ? [NSString stringWithFormat:@"退出 %@", appName]
           : [NSString stringWithFormat:@"Quit %@", appName],
        @selector(terminate:), @"q");

    // 文件
    NSMenuItem *fileItem = [[NSMenuItem alloc] initWithTitle:(zh ? @"文件" : @"File") action:nil keyEquivalent:@""];
    [mainMenu addItem:fileItem];
    NSMenu *fileMenu = [[NSMenu alloc] initWithTitle:(zh ? @"文件" : @"File")];
    fileItem.submenu = fileMenu;
    add(fileMenu, zh ? @"关闭窗口" : @"Close Window", @selector(performClose:), @"w");

    // 编辑（没有这些，webview 里的 ⌘C/⌘V/⌘A 也不生效）
    NSMenuItem *editItem = [[NSMenuItem alloc] initWithTitle:(zh ? @"编辑" : @"Edit") action:nil keyEquivalent:@""];
    [mainMenu addItem:editItem];
    NSMenu *editMenu = [[NSMenu alloc] initWithTitle:(zh ? @"编辑" : @"Edit")];
    editItem.submenu = editMenu;
    add(editMenu, zh ? @"撤销" : @"Undo", @selector(undo:), @"z");
    NSMenuItem *redo = add(editMenu, zh ? @"重做" : @"Redo", @selector(redo:), @"z");
    redo.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift;
    [editMenu addItem:[NSMenuItem separatorItem]];
    add(editMenu, zh ? @"剪切" : @"Cut", @selector(cut:), @"x");
    add(editMenu, zh ? @"拷贝" : @"Copy", @selector(copy:), @"c");
    add(editMenu, zh ? @"粘贴" : @"Paste", @selector(paste:), @"v");
    add(editMenu, zh ? @"全选" : @"Select All", @selector(selectAll:), @"a");

    // 窗口
    NSMenuItem *windowItem = [[NSMenuItem alloc] initWithTitle:(zh ? @"窗口" : @"Window") action:nil keyEquivalent:@""];
    [mainMenu addItem:windowItem];
    NSMenu *windowMenu = [[NSMenu alloc] initWithTitle:(zh ? @"窗口" : @"Window")];
    windowItem.submenu = windowMenu;
    add(windowMenu, zh ? @"最小化" : @"Minimize", @selector(performMiniaturize:), @"m");
    add(windowMenu, zh ? @"缩放" : @"Zoom", @selector(performZoom:), @"");
    [NSApp setWindowsMenu:windowMenu];

    [NSApp setMainMenu:mainMenu];
}

static void installMenu(void) {
    if (![NSApplication sharedApplication]) return;
    // 等运行时自己的初始化跑完再挂，避免被它覆盖
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.6 * NSEC_PER_SEC)),
                   dispatch_get_main_queue(), ^{
        buildMenu();
    });
}

__attribute__((constructor)) static void yaagl_menu_init(void) {
    // 注入变量会被子进程继承：wine 是 x86_64（Rosetta），加载这个库会直接崩。
    // 所以先把它清掉，保证只有启动器自己带着它。
    unsetenv("DYLD_INSERT_LIBRARIES");

    // 只对 .app 主进程生效，wine / wineserver 之类的子进程直接放过
    NSString *bundlePath = [[NSBundle mainBundle] bundlePath] ?: @"";
    if (![bundlePath containsString:@".app"]) return;

    dispatch_async(dispatch_get_main_queue(), ^{
        installMenu();
    });
}
