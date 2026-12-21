#include "guard.h"

#include <QtGui/QGuiApplication>
#include <QtGui/QWindow>

#import <UIKit/UIKit.h>

static UIResponder* p99First = nil;

@interface UIResponder (P99Guard)
- (void)p99_first:(id)sender;
@end

@implementation UIResponder (P99Guard)
- (void)p99_first:(id)sender
{
    p99First = self;
}
@end

void Guard::oneTimeCode()
{
    p99First = nil;
    [[UIApplication sharedApplication] sendAction:@selector(p99_first:) to:nil from:nil forEvent:nil];
    UIResponder* responder = p99First;
    p99First = nil;
    if (!responder || ![responder respondsToSelector:@selector(setTextContentType:)])
        return;
    [(id<UITextInputTraits>)responder setTextContentType:UITextContentTypeOneTimeCode];
    [responder reloadInputViews];
}

void Guard::secretShown(bool)
{
}

QVariantList Guard::corner(QWindow* window)
{
    if (!window || !window->handle())
        return { 0.0, 0.0 };
    UIView* view = reinterpret_cast<UIView*>(window->winId());
    if (!view)
        return { 0.0, 0.0 };
    if (@available(iOS 26.0, *)) {
        const UIEdgeInsets safe = view.safeAreaInsets;
        const UIEdgeInsets wide = [view edgeInsetsForLayoutRegion:[UIViewLayoutRegion safeAreaLayoutRegionWithCornerAdaptation:UIViewLayoutRegionAdaptivityAxisHorizontal]];
        const UIEdgeInsets tall = [view edgeInsetsForLayoutRegion:[UIViewLayoutRegion safeAreaLayoutRegionWithCornerAdaptation:UIViewLayoutRegionAdaptivityAxisVertical]];
        return { qMax(0.0, double(wide.left - safe.left)), qMax(0.0, double(tall.top - safe.top)) };
    }
    return { 0.0, 0.0 };
}

static UIView* p99View()
{
    QWindow* window = QGuiApplication::focusWindow();
    if (!window && !QGuiApplication::topLevelWindows().isEmpty())
        window = QGuiApplication::topLevelWindows().first();
    if (!window || !window->handle())
        return nil;
    return reinterpret_cast<UIView*>(window->winId());
}

static void p99Still(UIView* view)
{
    UIWindow* window = view.window;
    NSArray<UIGestureRecognizer*>* gestures = window.gestureRecognizers;
    for (UIGestureRecognizer* gesture in gestures) {
        if ([NSStringFromClass([gesture class]) isEqualToString:@"QIOSKeyboardListener"])
            [window removeGestureRecognizer:gesture];
    }
}

void Guard::watchKeyboard()
{
    [[NSNotificationCenter defaultCenter] addObserverForName:UIKeyboardWillChangeFrameNotification object:nil queue:nil usingBlock:^(NSNotification* note) {
        UIView* view = p99View();
        if (!view || !view.window)
            return;
        p99Still(view);
        const CGRect end = [note.userInfo[UIKeyboardFrameEndUserInfoKey] CGRectValue];
        UIScreen* screen = view.window.windowScene.screen;
        const CGRect seen = screen ? [view convertRect:end fromCoordinateSpace:screen.coordinateSpace] : [view convertRect:end fromView:nil];
        emit keyboardMoved(QRectF(seen.origin.x, seen.origin.y, seen.size.width, seen.size.height));
    }];
    [[NSNotificationCenter defaultCenter] addObserverForName:UIKeyboardWillShowNotification object:nil queue:nil usingBlock:^(NSNotification*) {
        if (UIView* view = p99View())
            p99Still(view);
    }];
}
