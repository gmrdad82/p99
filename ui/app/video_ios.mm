#include "video.h"

#import <AVFoundation/AVFoundation.h>
#import <AVKit/AVKit.h>
#import <UIKit/UIKit.h>

void Video::play(const QUrl& file, const QString& type)
{
    UIWindow* window = nil;
    for (UIScene* scene in UIApplication.sharedApplication.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class])
            continue;
        for (UIWindow* one in static_cast<UIWindowScene*>(scene).windows) {
            if (!window || one.isKeyWindow)
                window = one;
        }
    }
    UIViewController* top = window.rootViewController;
    while (top.presentedViewController)
        top = top.presentedViewController;
    if (!top || [top isKindOfClass:AVPlayerViewController.class])
        return;
    AVURLAsset* film = [AVURLAsset URLAssetWithURL:file.toNSURL() options:type.isEmpty() ? nil : @{ AVURLAssetOverrideMIMETypeKey: type.toNSString() }];
    if (!film.playable) {
        emit refused(file);
        return;
    }
    [AVAudioSession.sharedInstance setCategory:AVAudioSessionCategoryPlayback error:nil];
    AVPlayerViewController* screen = [[AVPlayerViewController alloc] init];
    screen.player = [AVPlayer playerWithPlayerItem:[AVPlayerItem playerItemWithAsset:film]];
    [top presentViewController:screen animated:YES completion:^{ [screen.player play]; }];
}
