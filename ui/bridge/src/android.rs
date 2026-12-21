use std::ffi::c_void;

#[unsafe(no_mangle)]
pub extern "C" fn p99_android_start(vm: *mut c_void, context: *mut c_void) {
    if !vm.is_null() && !context.is_null() {
        unsafe { ndk_context::initialize_android_context(vm, context) }
    }
}
