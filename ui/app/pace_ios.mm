#include "pace.h"

#include <QtCore/QByteArray>
#include <QtCore/QTimer>
#include <QtQuick/QQuickWindow>

#include <atomic>
#include <cstdio>

#import <QuartzCore/QuartzCore.h>
#import <UIKit/UIKit.h>

@interface P99Pace : NSObject {
@public
    CFTimeInterval step;
}
- (void)tick:(CADisplayLink*)link;
@end

@implementation P99Pace
- (void)tick:(CADisplayLink*)link
{
    step = link.targetTimestamp - link.timestamp;
}
@end

namespace {

std::atomic<int> swapped { 0 };

}

void paceFastest(QObject* root)
{
    auto* window = qobject_cast<QQuickWindow*>(root);
    if (!window)
        return;
    const NSInteger most = UIScreen.mainScreen.maximumFramesPerSecond;
    P99Pace* pace = [[P99Pace alloc] init];
    CADisplayLink* link = [CADisplayLink displayLinkWithTarget:pace selector:@selector(tick:)];
    if (@available(iOS 15.0, *))
        link.preferredFrameRateRange = CAFrameRateRangeMake(most >= 120 ? 80 : most, most, most);
    else
        link.preferredFramesPerSecond = most;
    link.paused = YES;
    [link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
    auto* idle = new QTimer(window);
    idle->setSingleShot(true);
    idle->setInterval(250);
    QObject::connect(idle, &QTimer::timeout, window, [link] { link.paused = YES; });
    QObject::connect(window, &QQuickWindow::afterAnimating, window, [link, idle] {
        link.paused = NO;
        idle->start();
    });
    if (qEnvironmentVariableIsEmpty("P99_FRAMES"))
        return;
    QObject::connect(window, &QQuickWindow::frameSwapped, window, [] { swapped.fetch_add(1, std::memory_order_relaxed); }, Qt::DirectConnection);
    auto* every = new QTimer(window);
    every->setInterval(1000);
    QObject::connect(every, &QTimer::timeout, window, [pace, most] {
        const int frames = swapped.exchange(0, std::memory_order_relaxed);
        if (!frames)
            return;
        std::fprintf(stderr, "p99-frames: %d frames in 1 s, display step %.2f ms, screen up to %ld Hz\n", frames, pace->step * 1000.0, static_cast<long>(most));
        std::fflush(stderr);
    });
    every->start();
}
