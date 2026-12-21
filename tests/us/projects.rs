use serde_json::json;

use crate::fake;
use crate::home::Home;

#[test]
fn us_projects_002_p99_projects_order_puts_the_projects_in_my_order_and_reset_forgets_it() {
    let h = Home::new("us-projects-order", fake::any);

    let out = h.p99(&["projects", "order", "blog", "Shop"]);
    out.ok();
    assert_eq!(out.stdout, "your order in main: Blog, Shop\n");
    let put = h.stub.call("PUT", "/_p99/v1/project-order");
    assert!(put.signed);
    assert_eq!(put.json(), json!({"projects": ["blog", "Shop"]}));

    let said = h.p99(&["projects", "order", "Shop", "--json"]);
    said.ok();
    assert_eq!(said.json()["projects"], json!(["Shop", "Blog"]));
    assert_eq!(said.json()["space"]["slug"], "main");

    let reset = h.p99(&["projects", "order", "--reset"]);
    reset.ok();
    assert_eq!(
        reset.stdout,
        "your order in main is the space's own again, by name\n"
    );
    let calls = h.stub.calls("PUT", "/_p99/v1/project-order");
    assert_eq!(calls.last().unwrap().json(), json!({"projects": []}));

    h.p99(&["projects", "order"])
        .clap("the following required arguments were not provided:");
    h.p99(&["projects", "order", "Shop", "--reset"])
        .clap("the argument '[NAMES]...' cannot be used with '--reset'");
}

#[test]
fn us_projects_002_a_project_the_space_lacks_is_refused_in_one_line() {
    let h = Home::new("us-projects-order-missing", fake::any);

    h.p99(&["projects", "order", "Nowhere", "Shop"])
        .refused("no project is called Nowhere");
}
