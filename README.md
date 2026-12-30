# Timer

## Спосіб 1: зібрати інсталятор на своєму комп'ютері (Windows 10/11)
1. Встановіть Node.js LTS (nodejs.org).
2. Встановіть Microsoft C++ Build Tools, позначивши "Desktop development with C++".
3. Встановіть Rust через rustup (rustup.rs), варіант за замовчуванням.
4. WebView2 у Windows 11 вже є; для Windows 10 за потреби встановіть Evergreen Runtime з сайту Microsoft.
5. Розпакуйте архів (краще в C:\dev\Timer), відкрийте PowerShell у цій теці:

       npm install
       npm run build

6. Інсталятор: src-tauri\target\release\bundle\nsis\Timer_1.0.0_x64-setup.exe

Перша збірка триває довго. Пробний запуск без інсталятора: npm run dev

## Спосіб 2: зібрати на GitHub, нічого не встановлюючи
1. Створіть репозиторій і завантажте в нього весь вміст теки (разом із .github, зручно через GitHub Desktop).
2. Вкладка Actions > Build Timer > дочекайтеся завершення.
3. Завантажте артефакт Timer-windows (.exe) або Timer-macos (.dmg).

SmartScreen може попередити (немає цифрового підпису): "Докладніше" > "Усе одно запустити".
Дані: локальна база timer.db у %APPDATA%\ua.local.timer. CSV зберігається в "Завантаження".

## macOS (13.3 і новіше, Apple Silicon та Intel)
Відкрийте .dmg і перетягніть Timer у "Програми". Якщо macOS блокує запуск: Системні параметри > Приватність і безпека > "Усе одно відкрити".
Якщо пише, що програму пошкоджено (і ви довіряєте файлу): xattr -cr /Applications/Timer.app
Дані: ~/Library/Application Support/ua.local.timer
