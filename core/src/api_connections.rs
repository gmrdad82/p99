use super::{Core, CoreError, from_door};
use crate::connections::Connected;

impl Core {
    pub fn connections(&self, space: &str) -> Result<Connected, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.connections(space);
        }
        self.owner_reach(space)?.connections().map_err(from_door)
    }

    pub fn end_connection(&self, space: &str, id: i64) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.end_connection(space, id);
        }
        self.owner_reach(space)?
            .end_connection(id)
            .map(drop)
            .map_err(from_door)
    }
}
